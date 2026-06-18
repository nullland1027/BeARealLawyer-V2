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
		{ID: "invalid-id", Name: "非法 ID", GanttColor: "pink"},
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
		if project.Name == "非法 ID" && project.GanttColor != "" {
			t.Fatalf("invalid imported gantt color was retained: %q", project.GanttColor)
		}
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

func TestSaveProjectPersistsGanttColor(t *testing.T) {
	handler := newTestProjectHandler(t)
	saved, err := handler.SaveProject(models.Project{Name: "彩色案件", GanttColor: "violet"})
	if err != nil {
		t.Fatal(err)
	}
	if saved.GanttColor != "violet" {
		t.Fatalf("unexpected gantt color: %q", saved.GanttColor)
	}

	projects, err := handler.GetProjects()
	if err != nil {
		t.Fatal(err)
	}
	if projects[0].GanttColor != "violet" {
		t.Fatalf("gantt color was not persisted: %q", projects[0].GanttColor)
	}
}

func TestSaveProjectRejectsInvalidGanttColor(t *testing.T) {
	handler := newTestProjectHandler(t)
	if _, err := handler.SaveProject(models.Project{Name: "非法颜色", GanttColor: "pink"}); err == nil {
		t.Fatal("expected unsupported gantt color to fail")
	}
}

func TestApplyTrackingDatesForLifecycle(t *testing.T) {
	now := time.Date(2026, time.June, 18, 12, 0, 0, 0, time.Local)
	active := models.Project{Status: "正在处理", TrackingStart: "2026-06-01"}
	closed := active
	closed.Status = models.ClosedStatus

	if err := applyTrackingDates(&closed, &active, now); err != nil {
		t.Fatal(err)
	}
	if closed.ClosedAt != "2026-06-18" {
		t.Fatalf("unexpected closed date: %q", closed.ClosedAt)
	}

	reopened := closed
	reopened.Status = "正在处理"
	if err := applyTrackingDates(&reopened, &closed, now); err != nil {
		t.Fatal(err)
	}
	if reopened.ClosedAt != "" {
		t.Fatalf("reopened project retained closed date: %q", reopened.ClosedAt)
	}
}

func TestApplyTrackingDatesPreservesUnknownHistoricalClosedDate(t *testing.T) {
	now := time.Date(2026, time.June, 18, 12, 0, 0, 0, time.Local)
	previous := models.Project{Status: models.ClosedStatus, TrackingStart: "2024-01-01"}
	updated := previous

	if err := applyTrackingDates(&updated, &previous, now); err != nil {
		t.Fatal(err)
	}
	if updated.ClosedAt != "" {
		t.Fatalf("historical project received a fabricated closed date: %q", updated.ClosedAt)
	}
}

func TestApplyTrackingDatesValidatesRange(t *testing.T) {
	project := models.Project{
		Status:        models.ClosedStatus,
		TrackingStart: "2026-06-18",
		ClosedAt:      "2026-06-17",
	}
	if err := applyTrackingDates(&project, nil, time.Now()); err == nil {
		t.Fatal("expected closed date before tracking start to fail")
	}
}

func TestUpdateProjectsAppliesClosedAndReopenedDates(t *testing.T) {
	handler := newTestProjectHandler(t)
	saved, err := handler.SaveProject(models.Project{
		Name:          "状态流转案件",
		Status:        "正在处理",
		TrackingStart: "2026-01-01",
	})
	if err != nil {
		t.Fatal(err)
	}

	saved.Status = models.ClosedStatus
	if err := handler.UpdateProjects([]models.Project{saved}); err != nil {
		t.Fatal(err)
	}
	projects, err := handler.GetProjects()
	if err != nil {
		t.Fatal(err)
	}
	if projects[0].ClosedAt == "" {
		t.Fatal("dragging to closed did not set closed date")
	}

	projects[0].Status = "正在处理"
	if err := handler.UpdateProjects(projects); err != nil {
		t.Fatal(err)
	}
	projects, err = handler.GetProjects()
	if err != nil {
		t.Fatal(err)
	}
	if projects[0].ClosedAt != "" {
		t.Fatalf("reopened project retained closed date: %q", projects[0].ClosedAt)
	}
}

func newTestProjectHandler(t *testing.T) *ProjectHandler {
	t.Helper()
	return NewProjectHandler(repository.NewProjectRepositoryAtPath(filepath.Join(t.TempDir(), "projects.json")))
}
