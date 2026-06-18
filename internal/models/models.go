package models

import "time"

const ClosedStatus = "已结案"

var ganttColors = map[string]struct{}{
	"red":    {},
	"orange": {},
	"yellow": {},
	"green":  {},
	"blue":   {},
	"indigo": {},
	"violet": {},
}

// Project represents a legal case/project
type Project struct {
	ID        string     `json:"id"`
	Name      string     `json:"name"`
	Client    string     `json:"client"`
	Opponent  string     `json:"opponent"`
	Lawyer    string     `json:"lawyer"`
	Status    string     `json:"status"`
	Stage     string     `json:"stage"`
	Notes     string     `json:"notes"`
	Files     []FileLink `json:"files"`
	CreatedAt string     `json:"created_at"`
	// TrackingStart and ClosedAt use YYYY-MM-DD for stable frontend date inputs.
	TrackingStart string `json:"tracking_start"`
	ClosedAt      string `json:"closed_at"`
	GanttColor    string `json:"gantt_color"`
	SortOrder     int    `json:"sort_order"`
}

// IsValidGanttColor accepts an empty value for status-based coloring.
func IsValidGanttColor(color string) bool {
	if color == "" {
		return true
	}
	_, ok := ganttColors[color]
	return ok
}

// EnsureDefaults sets default values for a project
func (p *Project) EnsureDefaults() {
	p.EnsureDefaultsAt(time.Now())
}

// EnsureDefaultsAt sets defaults using the supplied clock.
func (p *Project) EnsureDefaultsAt(now time.Time) {
	if p.Status == "" {
		p.Status = "等待接手"
	}
	if p.CreatedAt == "" {
		p.CreatedAt = now.Format(time.RFC3339Nano)
	}
	if p.TrackingStart == "" {
		p.TrackingStart = dateFromCreatedAt(p.CreatedAt, now)
	}
}

func dateFromCreatedAt(value string, fallback time.Time) string {
	formats := []string{
		time.RFC3339Nano,
		time.RFC3339,
		"2006-01-02T15:04:05",
		"2006-01-02 15:04:05",
		time.DateOnly,
	}
	for _, format := range formats {
		parsed, err := time.ParseInLocation(format, value, time.Local)
		if err == nil {
			return parsed.Format(time.DateOnly)
		}
	}
	return fallback.Format(time.DateOnly)
}

// FileLink represents a reference to a file or folder
type FileLink struct {
	Path      string `json:"path"`
	Name      string `json:"name"`
	Extension string `json:"extension"`
	IsFolder  bool   `json:"is_folder"`
}
