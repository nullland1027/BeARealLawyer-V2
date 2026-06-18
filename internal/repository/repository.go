package repository

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"sync"

	"be-a-real-lawyer-v2/internal/models"
)

// ProjectRepository handles project data persistence
type ProjectRepository struct {
	dataPath string
	mu       sync.RWMutex
}

// NewProjectRepository creates a new repository instance
func NewProjectRepository() *ProjectRepository {
	homeDir, err := os.UserHomeDir()
	if err != nil {
		homeDir = "."
	}

	dataDir := filepath.Join(homeDir, ".be-a-real-lawyer")
	if err := os.MkdirAll(dataDir, 0755); err != nil {
		fmt.Printf("Error creating data directory: %v\n", err)
	}

	return &ProjectRepository{
		dataPath: filepath.Join(dataDir, "projects.json"),
	}
}

// NewProjectRepositoryAtPath creates a repository at a specific path.
// It is useful for tests and explicit data migrations.
func NewProjectRepositoryAtPath(dataPath string) *ProjectRepository {
	return &ProjectRepository{dataPath: dataPath}
}

// Load retrieves all projects from storage
func (r *ProjectRepository) Load() ([]models.Project, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()

	return r.load()
}

func (r *ProjectRepository) load() ([]models.Project, error) {
	data, err := os.ReadFile(r.dataPath)
	if err != nil {
		if os.IsNotExist(err) {
			return []models.Project{}, nil
		}
		return nil, err
	}

	var projects []models.Project
	if err := json.Unmarshal(data, &projects); err != nil {
		return nil, err
	}

	return projects, nil
}

// Save persists all projects to storage
func (r *ProjectRepository) Save(projects []models.Project) error {
	r.mu.Lock()
	defer r.mu.Unlock()

	return r.save(projects)
}

func (r *ProjectRepository) save(projects []models.Project) error {
	data, err := json.MarshalIndent(projects, "", "  ")
	if err != nil {
		return err
	}

	if err := os.MkdirAll(filepath.Dir(r.dataPath), 0755); err != nil {
		return fmt.Errorf("create data directory: %w", err)
	}

	tempFile, err := os.CreateTemp(filepath.Dir(r.dataPath), ".projects-*.tmp")
	if err != nil {
		return fmt.Errorf("create temporary data file: %w", err)
	}
	tempPath := tempFile.Name()
	defer os.Remove(tempPath)

	if err := tempFile.Chmod(0600); err != nil {
		tempFile.Close()
		return fmt.Errorf("set data file permissions: %w", err)
	}
	if _, err := tempFile.Write(data); err != nil {
		tempFile.Close()
		return fmt.Errorf("write temporary data file: %w", err)
	}
	if err := tempFile.Sync(); err != nil {
		tempFile.Close()
		return fmt.Errorf("sync temporary data file: %w", err)
	}
	if err := tempFile.Close(); err != nil {
		return fmt.Errorf("close temporary data file: %w", err)
	}
	if err := os.Rename(tempPath, r.dataPath); err != nil {
		return fmt.Errorf("replace data file: %w", err)
	}

	return nil
}

// FindByID finds a project by its ID
func (r *ProjectRepository) FindByID(id string) (*models.Project, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()

	projects, err := r.load()
	if err != nil {
		return nil, err
	}

	for _, p := range projects {
		if p.ID == id {
			return &p, nil
		}
	}

	return nil, nil
}

// Delete removes a project by ID
func (r *ProjectRepository) Delete(id string) error {
	r.mu.Lock()
	defer r.mu.Unlock()

	projects, err := r.load()
	if err != nil {
		return err
	}

	newProjects := make([]models.Project, 0, len(projects))
	for _, p := range projects {
		if p.ID != id {
			newProjects = append(newProjects, p)
		}
	}

	return r.save(newProjects)
}

// Upsert creates or updates a project
func (r *ProjectRepository) Upsert(project models.Project) error {
	r.mu.Lock()
	defer r.mu.Unlock()

	projects, err := r.load()
	if err != nil {
		return err
	}

	found := false
	for i, p := range projects {
		if p.ID == project.ID {
			projects[i] = project
			found = true
			break
		}
	}

	if !found {
		projects = append([]models.Project{project}, projects...)
	}

	return r.save(projects)
}
