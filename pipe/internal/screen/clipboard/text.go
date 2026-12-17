package clipboard

import (
	"bytes"
	"strings"
)

// Both the extension's text and Windows' CF_UNICODETEXT end lines with CR LF; a lone CR or LF,
// as a browser's text has, becomes one (noVNC does the same before it sends).
var crlf = strings.NewReplacer("\r\n", "\r\n", "\r", "\r\n", "\n", "\r\n")

func toCRLF(s string) string { return crlf.Replace(s) }

// fromUTF8 is the extension's text up to its terminating NUL, any invalid byte replaced.
func fromUTF8(b []byte) string {
	if end := bytes.IndexByte(b, 0); end >= 0 {
		b = b[:end]
	}
	return strings.ToValidUTF8(string(b), "�")
}

// fromLatin1 is the original message's ISO 8859-1 text, whose bytes are the first 256 code points.
func fromLatin1(b []byte) string {
	if end := bytes.IndexByte(b, 0); end >= 0 {
		b = b[:end]
	}
	runes := make([]rune, len(b))
	for i, c := range b {
		runes[i] = rune(c)
	}
	return string(runes)
}
