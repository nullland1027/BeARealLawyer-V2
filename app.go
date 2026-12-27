package main

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"image"
	_ "image/jpeg"
	_ "image/png"
	"os"
	"path/filepath"
	"strings"

	"be-a-real-lawyer-v2/internal/handlers"
	"be-a-real-lawyer-v2/internal/models"
	"be-a-real-lawyer-v2/internal/repository"

	"github.com/wailsapp/wails/v2/pkg/runtime"
)

// App struct - main application structure that binds to frontend
type App struct {
	ctx            context.Context
	projectHandler *handlers.ProjectHandler
	fileHandler    *handlers.FileHandler
}

// NewApp creates a new App application struct
func NewApp() *App {
	repo := repository.NewProjectRepository()
	return &App{
		projectHandler: handlers.NewProjectHandler(repo),
		fileHandler:    handlers.NewFileHandler(),
	}
}

// startup is called when the app starts
func (a *App) startup(ctx context.Context) {
	a.ctx = ctx
	a.fileHandler.SetContext(ctx)
}

// --- Project Methods (exposed to frontend) ---

// GetProjects returns all projects
func (a *App) GetProjects() ([]models.Project, error) {
	return a.projectHandler.GetProjects()
}

// SaveProject creates or updates a project
func (a *App) SaveProject(p models.Project) (models.Project, error) {
	return a.projectHandler.SaveProject(p)
}

// DeleteProject removes a project by ID
func (a *App) DeleteProject(id string) error {
	return a.projectHandler.DeleteProject(id)
}

// UpdateProjects updates all projects (for reordering)
func (a *App) UpdateProjects(projects []models.Project) error {
	return a.projectHandler.UpdateProjects(projects)
}

// DeleteAllProjects removes all projects
func (a *App) DeleteAllProjects() (int, error) {
	return a.projectHandler.DeleteAllProjects()
}

// ImportProjectsFromFile opens a file dialog and imports projects from selected JSON file
func (a *App) ImportProjectsFromFile() (int, error) {
	fmt.Println("ImportProjectsFromFile called")

	// Open file dialog to select JSON file
	selection, err := runtime.OpenFileDialog(a.ctx, runtime.OpenDialogOptions{
		Title: "选择要导入的数据文件",
		Filters: []runtime.FileFilter{
			{DisplayName: "JSON Files", Pattern: "*.json"},
		},
	})

	if err != nil {
		fmt.Printf("File dialog error: %v\n", err)
		return 0, fmt.Errorf("打开文件对话框失败: %w", err)
	}

	if selection == "" {
		fmt.Println("User cancelled file selection")
		return 0, nil // User cancelled
	}

	fmt.Printf("Selected file: %s\n", selection)

	// Read file content
	data, err := os.ReadFile(selection)
	if err != nil {
		fmt.Printf("Read file error: %v\n", err)
		return 0, fmt.Errorf("读取文件失败: %w", err)
	}

	fmt.Printf("File read successfully, size: %d bytes\n", len(data))

	// Parse JSON
	var projects []models.Project
	if err := json.Unmarshal(data, &projects); err != nil {
		fmt.Printf("JSON parse error: %v\n", err)
		return 0, fmt.Errorf("解析JSON失败: %w", err)
	}

	fmt.Printf("Parsed %d projects from file\n", len(projects))

	// Import projects
	count, err := a.projectHandler.ImportProjects(projects)
	if err != nil {
		fmt.Printf("Import error: %v\n", err)
		return 0, fmt.Errorf("导入失败: %w", err)
	}

	fmt.Printf("Successfully imported %d projects\n", count)
	return count, nil
}

// --- File Methods (exposed to frontend) ---

// SelectFiles opens a file selection dialog
func (a *App) SelectFiles() []models.FileLink {
	return a.fileHandler.SelectFiles()
}

// SelectFolder opens a folder selection dialog
func (a *App) SelectFolder() []models.FileLink {
	return a.fileHandler.SelectFolder()
}

// OpenFile opens a file or folder with the system default application
func (a *App) OpenFile(path string) error {
	return a.fileHandler.OpenFile(path)
}

// CheckPath returns file info for a given path
func (a *App) CheckPath(path string) models.FileLink {
	return a.fileHandler.CheckPath(path)
}

// SelectScanImages selects one or more local document photos without copying them.
func (a *App) SelectScanImages() ([]models.FileLink, error) {
	paths, err := runtime.OpenMultipleFilesDialog(a.ctx, runtime.OpenDialogOptions{
		Title:   "选择文档图片（可多选）",
		Filters: []runtime.FileFilter{{DisplayName: "JPG / PNG 图片", Pattern: "*.jpg;*.jpeg;*.png;*.JPG;*.JPEG;*.PNG"}},
	})
	if err != nil {
		return nil, fmt.Errorf("选择图片失败: %w", err)
	}
	files := make([]models.FileLink, 0, len(paths))
	for _, path := range paths {
		files = append(files, models.FileLink{Path: path, Name: filepath.Base(path)})
	}
	return files, nil
}

// ReadScanImage validates the actual format, including images with uppercase extensions.
func (a *App) ReadScanImage(path string) (string, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return "", fmt.Errorf("读取图片失败: %w", err)
	}
	_, format, err := image.DecodeConfig(bytes.NewReader(data))
	if err != nil || (format != "jpeg" && format != "png") {
		return "", fmt.Errorf("%s 不是有效的 JPG 或 PNG 图片", filepath.Base(path))
	}
	return "data:image/" + format + ";base64," + base64.StdEncoding.EncodeToString(data), nil
}

// SaveScanPDF uses the native Save As dialog for both the filename and destination.
// An empty result means the user cancelled; it is not an export failure.
func (a *App) SaveScanPDF(filename, encoded string) (string, error) {
	filename = strings.TrimSpace(filename)
	if filename == "" || strings.ContainsAny(filename, `/\:*?"<>|`) || strings.EqualFold(filename, ".pdf") {
		return "", fmt.Errorf("请输入有效的 PDF 文件名，不要包含路径或特殊字符")
	}
	if !strings.EqualFold(filepath.Ext(filename), ".pdf") {
		filename += ".pdf"
	}
	data, err := base64.StdEncoding.DecodeString(encoded)
	if err != nil || !bytes.HasPrefix(data, []byte("%PDF-")) {
		return "", fmt.Errorf("PDF 数据无效，请重新导出")
	}
	selection, err := runtime.SaveFileDialog(a.ctx, runtime.SaveDialogOptions{
		Title:                "保存扫描 PDF",
		DefaultFilename:      filename,
		CanCreateDirectories: true,
		Filters:              []runtime.FileFilter{{DisplayName: "PDF 文档", Pattern: "*.pdf"}},
	})
	if err != nil {
		return "", fmt.Errorf("打开保存窗口失败: %w", err)
	}
	if selection == "" {
		return "", nil
	}
	path := selection
	if !strings.EqualFold(filepath.Ext(path), ".pdf") {
		path += ".pdf"
		// The native dialog only confirmed the original path, so check the added suffix.
		if _, statErr := os.Stat(path); statErr == nil {
			answer, dialogErr := runtime.MessageDialog(a.ctx, runtime.MessageDialogOptions{
				Type: runtime.QuestionDialog, Title: "替换文件",
				Message: filepath.Base(path) + " 已存在，是否替换？",
				Buttons: []string{"取消", "替换"}, DefaultButton: "取消", CancelButton: "取消",
			})
			if dialogErr != nil {
				return "", dialogErr
			}
			if answer != "替换" {
				return "", nil
			}
		}
	}
	if err := writeScanPDF(path, data); err != nil {
		return "", err
	}
	return path, nil
}

// Write in the destination directory and rename only after the PDF is complete.
func writeScanPDF(path string, data []byte) error {
	file, err := os.CreateTemp(filepath.Dir(path), ".scan-*.pdf")
	if err != nil {
		return fmt.Errorf("无法写入保存目录: %w", err)
	}
	defer os.Remove(file.Name())
	if _, err := file.Write(data); err != nil {
		file.Close()
		return fmt.Errorf("保存 PDF 失败: %w", err)
	}
	if err := file.Close(); err != nil {
		return fmt.Errorf("保存 PDF 失败: %w", err)
	}
	if err := os.Rename(file.Name(), path); err != nil {
		return fmt.Errorf("保存 PDF 失败: %w", err)
	}
	return nil
}
