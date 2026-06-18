package repository

import (
	"fmt"
	"os"
	"path/filepath"
	"sync"
	"testing"

	"be-a-real-lawyer-v2/internal/models"
)

func TestSaveLoadAndAtomicCleanup(t *testing.T) {
	dataPath := filepath.Join(t.TempDir(), "nested", "projects.json")
	repo := NewProjectRepositoryAtPath(dataPath)
	projects := []models.Project{{ID: "one", Name: "案件一"}}

	if err := repo.Save(projects); err != nil {
		t.Fatal(err)
	}

	loaded, err := repo.Load()
	if err != nil {
		t.Fatal(err)
	}
	if len(loaded) != 1 || loaded[0].ID != "one" {
		t.Fatalf("unexpected projects: %#v", loaded)
	}

	info, err := os.Stat(dataPath)
	if err != nil {
		t.Fatal(err)
	}
	if got := info.Mode().Perm(); got != 0600 {
		t.Fatalf("unexpected data file permissions: %o", got)
	}

	tempFiles, err := filepath.Glob(filepath.Join(filepath.Dir(dataPath), ".projects-*.tmp"))
	if err != nil {
		t.Fatal(err)
	}
	if len(tempFiles) != 0 {
		t.Fatalf("temporary files were not cleaned up: %v", tempFiles)
	}
}

func TestConcurrentUpsertDoesNotLoseProjects(t *testing.T) {
	repo := NewProjectRepositoryAtPath(filepath.Join(t.TempDir(), "projects.json"))

	const projectCount = 20
	var wg sync.WaitGroup
	for i := 0; i < projectCount; i++ {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			if err := repo.Upsert(models.Project{ID: fmt.Sprintf("project-%d", i)}); err != nil {
				t.Errorf("upsert project %d: %v", i, err)
			}
		}(i)
	}
	wg.Wait()

	projects, err := repo.Load()
	if err != nil {
		t.Fatal(err)
	}
	if len(projects) != projectCount {
		t.Fatalf("got %d projects, want %d", len(projects), projectCount)
	}
}

func TestLoadRejectsCorruptData(t *testing.T) {
	dataPath := filepath.Join(t.TempDir(), "projects.json")
	if err := os.WriteFile(dataPath, []byte("not-json"), 0600); err != nil {
		t.Fatal(err)
	}

	if _, err := NewProjectRepositoryAtPath(dataPath).Load(); err == nil {
		t.Fatal("expected invalid JSON to return an error")
	}
}
