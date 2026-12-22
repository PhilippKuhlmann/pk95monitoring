package backup

import (
	"bufio"
	"crypto/aes"
	"crypto/cipher"
	"crypto/pbkdf2"
	"crypto/rand"
	"crypto/sha256"
	"encoding/binary"
	"errors"
	"fmt"
	"io"
)

// Encrypted backups: a header (magic, PBKDF2 iterations, salt) and the archive in chunks of
// 64 KiB, each sealed with AES-256-GCM. The key belongs to one file (random salt), so the nonce
// is the chunk number and a flag for the last chunk: chunks cannot be reordered, and a file that
// was cut off does not decrypt.
const (
	magic      = "PK95BKP1"
	saltLen    = 16
	headerLen  = len(magic) + 4 + saltLen
	chunkLen   = 64 << 10
	tagLen     = 16
	maxKeyIter = 5_000_000 // a crafted file must not keep the server busy
)

// KeyIter is the PBKDF2-HMAC-SHA256 iteration count of new files (tests lower it).
var KeyIter = 600_000

// Errors shown to the user.
var (
	ErrPassword = errors.New("Das Passwort der Sicherung stimmt nicht, oder die Datei ist beschädigt.")
	// ErrRefused is the kind of all other errors whose text is for the user.
	ErrRefused = errors.New("refused")
	ErrDamaged = refuse("Die Sicherung ist beschädigt oder unvollständig.")
)

type refused string

func (e refused) Error() string        { return string(e) }
func (e refused) Is(target error) bool { return target == ErrRefused || target == error(e) }

func refuse(text string, args ...any) error { return refused(fmt.Sprintf(text, args...)) }

func aead(password string, salt []byte, iter int) (cipher.AEAD, error) {
	key, err := pbkdf2.Key(sha256.New, password, salt, iter, 32)
	if err != nil {
		return nil, err
	}
	b, err := aes.NewCipher(key)
	if err != nil {
		return nil, err
	}
	return cipher.NewGCM(b)
}

func nonce(n uint64, last bool) []byte {
	b := make([]byte, 12)
	binary.BigEndian.PutUint64(b[3:], n)
	if last {
		b[11] = 1
	}
	return b
}

// EncryptedSize is the size of an encrypted file of n bytes.
func EncryptedSize(n int64) int64 {
	chunks := max((n+chunkLen-1)/chunkLen, 1)
	return int64(headerLen) + n + chunks*tagLen
}

// Encrypt copies r encrypted to w.
func Encrypt(w io.Writer, r io.Reader, password string) error {
	header := make([]byte, headerLen)
	copy(header, magic)
	binary.BigEndian.PutUint32(header[len(magic):], uint32(KeyIter))
	salt := header[len(magic)+4:]
	if _, err := rand.Read(salt); err != nil {
		return err
	}
	gcm, err := aead(password, salt, KeyIter)
	if err != nil {
		return err
	}
	if _, err := w.Write(header); err != nil {
		return err
	}
	br, buf := bufio.NewReaderSize(r, chunkLen+1), make([]byte, chunkLen, chunkLen+tagLen)
	for i := uint64(0); ; i++ {
		n, last, err := readChunk(br, buf)
		if err != nil {
			return err
		}
		if _, err := w.Write(gcm.Seal(buf[:0], nonce(i, last), buf[:n], header)); err != nil {
			return err
		}
		if last {
			return nil
		}
	}
}

// readChunk fills buf and tells whether nothing follows.
func readChunk(br *bufio.Reader, buf []byte) (n int, last bool, err error) {
	n, err = io.ReadFull(br, buf)
	if err == io.EOF || err == io.ErrUnexpectedEOF {
		return n, true, nil
	}
	if err != nil {
		return n, false, err
	}
	if _, err = br.Peek(1); err == io.EOF {
		return n, true, nil
	}
	return n, false, err
}

type decrypter struct {
	br     *bufio.Reader
	gcm    cipher.AEAD
	header []byte
	buf    []byte // sealed chunk, decrypted in place
	plain  []byte // rest of the current chunk
	n      uint64
	last   bool
}

// isEncrypted looks for the header without reading it.
func isEncrypted(br *bufio.Reader) bool {
	b, _ := br.Peek(len(magic))
	return string(b) == magic
}

func newDecrypter(br *bufio.Reader, password string) (*decrypter, error) {
	header := make([]byte, headerLen)
	if _, err := io.ReadFull(br, header); err != nil {
		return nil, readErr(err)
	}
	iter := binary.BigEndian.Uint32(header[len(magic):])
	if iter < 1 || iter > maxKeyIter {
		return nil, ErrDamaged
	}
	gcm, err := aead(password, header[len(magic)+4:], int(iter))
	if err != nil {
		return nil, err
	}
	return &decrypter{br: br, gcm: gcm, header: header, buf: make([]byte, chunkLen+tagLen)}, nil
}

func (d *decrypter) Read(p []byte) (int, error) {
	for len(d.plain) == 0 {
		if d.last {
			return 0, io.EOF
		}
		n, last, err := readChunk(d.br, d.buf)
		if err != nil {
			return 0, err
		}
		plain, err := d.gcm.Open(d.buf[:0], nonce(d.n, last), d.buf[:n], d.header)
		if err != nil {
			if d.n == 0 {
				return 0, ErrPassword
			}
			return 0, ErrDamaged
		}
		d.plain, d.last = plain, last
		d.n++
	}
	n := copy(p, d.plain)
	d.plain = d.plain[n:]
	return n, nil
}

// readErr is ErrDamaged for data that ends too early.
func readErr(err error) error {
	if err == io.EOF || err == io.ErrUnexpectedEOF {
		return ErrDamaged
	}
	return err
}
