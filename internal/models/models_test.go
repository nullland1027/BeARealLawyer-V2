package models

import (
	"encoding/json"
	"testing"
	"time"
)

func TestProjectEnsureDefaults(t *testing.T) {
	now := time.Date(2026, time.June, 18, 14, 30, 0, 0, time.Local)
	project := Project{}
	project.EnsureDefaultsAt(now)

	if project.Status != "等待接手" {
		t.Fatalf("unexpected default status: %q", project.Status)
	}
	if _, err := time.Parse(time.RFC3339Nano, project.CreatedAt); err != nil {
		t.Fatalf("created_at is not RFC3339: %q: %v", project.CreatedAt, err)
	}
	if project.TrackingStart != "2026-06-18" {
		t.Fatalf("unexpected tracking start: %q", project.TrackingStart)
	}
}

func TestProjectCreatedAtRoundTrip(t *testing.T) {
	const legacyTime = "2024-02-03 10:11:12"
	project := Project{ID: "project-1", CreatedAt: legacyTime}

	data, err := json.Marshal(project)
	if err != nil {
		t.Fatal(err)
	}

	var decoded Project
	if err := json.Unmarshal(data, &decoded); err != nil {
		t.Fatal(err)
	}
	if decoded.CreatedAt != legacyTime {
		t.Fatalf("created_at changed during round trip: got %q", decoded.CreatedAt)
	}
}

func TestProjectTrackingStartUsesLegacyCreatedAt(t *testing.T) {
	project := Project{CreatedAt: "2024-02-03 10:11:12"}
	project.EnsureDefaultsAt(time.Date(2026, time.June, 18, 0, 0, 0, 0, time.Local))

	if project.TrackingStart != "2024-02-03" {
		t.Fatalf("unexpected tracking start: %q", project.TrackingStart)
	}
}

func TestGanttColorValidation(t *testing.T) {
	valid := []string{"", "red", "orange", "yellow", "green", "blue", "indigo", "violet"}
	for _, color := range valid {
		if !IsValidGanttColor(color) {
			t.Errorf("expected %q to be valid", color)
		}
	}
	if IsValidGanttColor("pink") {
		t.Fatal("expected unsupported color to be invalid")
	}
}
