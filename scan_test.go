package main

import (
	"bytes"
	"encoding/base64"
	"image"
	"image/color"
	"image/jpeg"
	"image/png"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestReadScanImage(t *testing.T) {
	photo := image.NewRGBA(image.Rect(0, 0, 12, 18))
	photo.Set(4, 5, color.White)
	for _, format := range []string{"png", "jpeg"} {
		t.Run(format, func(t *testing.T) {
			var encoded bytes.Buffer
			if format == "png" {
				if err := png.Encode(&encoded, photo); err != nil {
					t.Fatal(err)
				}
			} else {
				if err := jpeg.Encode(&encoded, photo, nil); err != nil {
					t.Fatal(err)
				}
			}
			path := filepath.Join(t.TempDir(), "文档."+strings.ToUpper(format))
			if err := os.WriteFile(path, encoded.Bytes(), 0600); err != nil {
				t.Fatal(err)
			}
			dataURL, err := (&App{}).ReadScanImage(path)
			if err != nil {
				t.Fatal(err)
			}
			prefix := "data:image/" + format + ";base64,"
			if !strings.HasPrefix(dataURL, prefix) {
				t.Fatal("incorrect image format")
			}
			decoded, err := base64.StdEncoding.DecodeString(strings.TrimPrefix(dataURL, prefix))
			if err != nil || !bytes.Equal(decoded, encoded.Bytes()) {
				t.Fatal("source image changed")
			}
		})
	}
	invalid := filepath.Join(t.TempDir(), "invalid.png")
	if err := os.WriteFile(invalid, []byte("not an image"), 0600); err != nil {
		t.Fatal(err)
	}
	if _, err := (&App{}).ReadScanImage(invalid); err == nil {
		t.Fatal("accepted invalid image")
	}
	if _, err := (&App{}).ReadScanImage(invalid + ".missing"); err == nil {
		t.Fatal("accepted missing file")
	}
}

func TestSaveScanPDFRejectsInvalidInputBeforeDialog(t *testing.T) {
	for _, name := range []string{"", "../secret.pdf", "文档/扫描.pdf", ".PDF", "bad?.pdf"} {
		if _, err := (&App{}).SaveScanPDF(name, ""); err == nil {
			t.Fatalf("accepted filename %q", name)
		}
	}
	for _, encoded := range []string{"invalid base64", base64.StdEncoding.EncodeToString([]byte("not PDF"))} {
		if _, err := (&App{}).SaveScanPDF("文档.pdf", encoded); err == nil {
			t.Fatal("accepted invalid PDF")
		}
	}
}

func TestWriteScanPDF(t *testing.T) {
	directory := t.TempDir()
	path := filepath.Join(directory, "扫描.pdf")
	if err := os.WriteFile(path, []byte("old content"), 0600); err != nil {
		t.Fatal(err)
	}
	want := []byte("%PDF-1.3\ncomplete PDF")
	if err := writeScanPDF(path, want); err != nil {
		t.Fatal(err)
	}
	got, err := os.ReadFile(path)
	if err != nil || !bytes.Equal(got, want) {
		t.Fatal("saved PDF does not match")
	}
	if err := writeScanPDF(directory, want); err == nil {
		t.Fatal("accepted directory as destination")
	}
	entries, err := os.ReadDir(directory)
	if err != nil || len(entries) != 1 {
		t.Fatal("temporary PDF was not cleaned up")
	}
	if err := writeScanPDF(filepath.Join(directory, "missing", "扫描.pdf"), want); err == nil {
		t.Fatal("accepted missing directory")
	}
}
