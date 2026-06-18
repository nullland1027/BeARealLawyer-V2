package handlers

import (
	"os"
	"path/filepath"
	"testing"
	"time"

	"be-a-real-lawyer-v2/internal/models"
	"be-a-real-lawyer-v2/internal/repository"

	"github.com/google/uuid"
)

func TestSaveProjectSetsDefaults(t *testing.T) {
	handler := newTestProjectHandler(t)

	saved, err := handler.SaveProject(models.Project{Name: "测试案件"})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := uuid.Parse(saved.ID); err != nil {
		t.Fatalf("generated ID is invalid: %q", saved.ID)
	}
	if saved.Status != "等待接手" {
		t.Fatalf("unexpected status: %q", saved.Status)
	}
	if _, err := time.Parse(time.RFC3339Nano, saved.CreatedAt); err != nil {
		t.Fatalf("created_at is invalid: %q", saved.CreatedAt)
	}
}

func TestImportProjectsRepairsAndDeduplicatesIDs(t *testing.T) {
	handler := newTestProjectHandler(t)
	existingID := uuid.New().String()
	duplicateID := uuid.New().String()
	if _, err := handler.SaveProject(models.Project{ID: existingID, Name: "已有案件"}); err != nil {
		t.Fatal(err)
	}

	count, err := handler.ImportProjects([]models.Project{
		{ID: existingID, Name: "与已有数据重复"},
		{ID: duplicateID, Name: "首次出现"},
		{ID: duplicateID, Name: "导入文件内重复"},
		{ID: "", Name: "缺少 ID"},
		{ID: "invalid-id", Name: "非法 ID"},
	})
	if err != nil {
		t.Fatal(err)
	}
	if count != 3 {
		t.Fatalf("imported %d projects, want 3", count)
	}

	projects, err := handler.GetProjects()
	if err != nil {
		t.Fatal(err)
	}
	if len(projects) != 4 {
		t.Fatalf("got %d total projects, want 4", len(projects))
	}
	seen := make(map[string]struct{}, len(projects))
	for _, project := range projects {
		if _, err := uuid.Parse(project.ID); err != nil {
			t.Fatalf("project has invalid ID: %q", project.ID)
		}
		if _, exists := seen[project.ID]; exists {
			t.Fatalf("duplicate ID after import: %q", project.ID)
		}
		seen[project.ID] = struct{}{}
	}
}

func TestSaveProjectReturnsPersistenceError(t *testing.T) {
	root := t.TempDir()
	blocker := filepath.Join(root, "not-a-directory")
	if err := os.WriteFile(blocker, []byte("block"), 0600); err != nil {
		t.Fatal(err)
	}
	handler := NewProjectHandler(repository.NewProjectRepositoryAtPath(filepath.Join(blocker, "projects.json")))

	if _, err := handler.SaveProject(models.Project{Name: "无法保存"}); err == nil {
		t.Fatal("expected persistence error")
	}
}

func newTestProjectHandler(t *testing.T) *ProjectHandler {
	t.Helper()
	return NewProjectHandler(repository.NewProjectRepositoryAtPath(filepath.Join(t.TempDir(), "projects.json")))
}
