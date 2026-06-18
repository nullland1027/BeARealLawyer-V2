package handlers

import (
	"fmt"
	"strings"

	"be-a-real-lawyer-v2/internal/models"
	"be-a-real-lawyer-v2/internal/repository"

	"github.com/google/uuid"
)

// ProjectHandler handles project-related operations
type ProjectHandler struct {
	repo *repository.ProjectRepository
}

// NewProjectHandler creates a new project handler
func NewProjectHandler(repo *repository.ProjectRepository) *ProjectHandler {
	return &ProjectHandler{repo: repo}
}

// GetProjects returns all projects
func (h *ProjectHandler) GetProjects() ([]models.Project, error) {
	projects, err := h.repo.Load()
	if err != nil {
		return nil, fmt.Errorf("load projects: %w", err)
	}
	return projects, nil
}

// SaveProject creates or updates a project
func (h *ProjectHandler) SaveProject(p models.Project) (models.Project, error) {
	p.EnsureDefaults()
	if p.ID == "" {
		p.ID = uuid.New().String()
	}

	if err := h.repo.Upsert(p); err != nil {
		return models.Project{}, fmt.Errorf("save project: %w", err)
	}

	return p, nil
}

// DeleteProject removes a project by ID
func (h *ProjectHandler) DeleteProject(id string) error {
	if err := h.repo.Delete(id); err != nil {
		return fmt.Errorf("delete project: %w", err)
	}
	return nil
}

// UpdateProjects updates all projects (for reordering)
func (h *ProjectHandler) UpdateProjects(projects []models.Project) error {
	if err := h.repo.Save(projects); err != nil {
		return fmt.Errorf("update projects: %w", err)
	}
	return nil
}

// DeleteAllProjects removes all projects
func (h *ProjectHandler) DeleteAllProjects() (int, error) {
	projects, err := h.repo.Load()
	if err != nil {
		return 0, fmt.Errorf("load projects: %w", err)
	}
	count := len(projects)
	if err := h.repo.Save([]models.Project{}); err != nil {
		return 0, fmt.Errorf("delete all projects: %w", err)
	}
	return count, nil
}

// ImportProjects imports projects from a list, merging with existing data
func (h *ProjectHandler) ImportProjects(newProjects []models.Project) (int, error) {
	existingProjects, err := h.repo.Load()
	if err != nil {
		return 0, fmt.Errorf("failed to load existing projects: %w", err)
	}

	// Create a map of existing IDs for quick lookup
	existingIDs := make(map[string]struct{})
	for _, p := range existingProjects {
		if p.ID != "" {
			existingIDs[p.ID] = struct{}{}
		}
	}

	// Add new projects that don't already exist
	importedCount := 0
	for _, p := range newProjects {
		p.ID = strings.TrimSpace(p.ID)
		if p.ID != "" {
			if _, exists := existingIDs[p.ID]; exists {
				continue
			}
		}

		if _, err := uuid.Parse(p.ID); err != nil {
			p.ID = uuid.New().String()
		}
		if _, exists := existingIDs[p.ID]; exists {
			continue
		}

		// Ensure defaults
		p.EnsureDefaults()

		// Add to existing projects
		existingProjects = append(existingProjects, p)
		existingIDs[p.ID] = struct{}{}
		importedCount++
	}

	// Update sort order
	for i := range existingProjects {
		existingProjects[i].SortOrder = i
	}

	// Save all projects
	if err := h.repo.Save(existingProjects); err != nil {
		return 0, fmt.Errorf("failed to save projects: %w", err)
	}

	return importedCount, nil
}
