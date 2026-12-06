package lynxmodelerHandlers

import (
	"context"
	"os"
	"path/filepath"
	"regexp"
	"strings"

	"docker-manager-go/src/appErrors"
	"docker-manager-go/src/desktop"
	lynxmodelerDtos "docker-manager-go/src/lynxmodeler/dtos"
	lynxmodelerFunctions "docker-manager-go/src/lynxmodeler/functions"
)

const (
	sqlExtension        = ".sql"
	htmlExtension       = ".html"
	exportFormatSql     = "sql"
	defaultExportName   = "model"
	invalidFileNameRune = "_"
)

var (
	sqlFileFilter          = desktop.FileFilter{DisplayName: "Arquivos SQL (*.sql)", Pattern: "*.sql"}
	htmlFileFilter         = desktop.FileFilter{DisplayName: "Páginas HTML (*.html)", Pattern: "*.html"}
	invalidFileNameChars   = regexp.MustCompile(`[\\/:*?"<>|]+`)
	errUnknownExportFormat = appErrors.New("lynxmodeler.unknownExportFormat", "formato de exportação desconhecido: {format}")
)

type exportFormat struct {
	filter    desktop.FileFilter
	extension string
}

var exportFormats = map[string]exportFormat{
	modelFileKindLynx: {filter: modelFileFilter, extension: modelExtension},
	modelFileKindDbm:  {filter: pgModelerFilter, extension: pgModelerExtension},
	exportFormatSql:   {filter: sqlFileFilter, extension: sqlExtension},
}

func exportFileName(modelName string, extension string) string {
	name := strings.TrimSpace(invalidFileNameChars.ReplaceAllString(modelName, invalidFileNameRune))
	if name == "" {
		name = defaultExportName
	}
	return name + extension
}

func exportContent(format string, path string, model lynxmodelerDtos.ModelDto) ([]byte, error) {
	if format != exportFormatSql {
		return encodeModelFile(path, model)
	}
	sql, err := lynxmodelerFunctions.GenerateDdl(model)
	if err != nil {
		return nil, err
	}
	return []byte(sql), nil
}

func writeExport(callContext context.Context, modelName string, selected exportFormat, content func(path string) ([]byte, error)) (string, error) {
	path, err := desktop.ChooseSaveLocation(callContext, desktop.FileDialogOptions{
		Title:           "Exportar modelo",
		DefaultFilename: exportFileName(modelName, selected.extension),
		Filters:         []desktop.FileFilter{selected.filter, allFilesFilter},
	})
	if err != nil || path == "" {
		return "", err
	}
	if filepath.Ext(path) == "" {
		path += selected.extension
	}
	data, err := content(path)
	if err != nil {
		return "", err
	}
	if err := backupOriginal(path); err != nil {
		return "", err
	}
	if err := os.WriteFile(path, data, 0o644); err != nil {
		return "", err
	}
	return path, nil
}

func (handlerStruct *LynxModelerHandlerStruct) ExportModelFile(callContext context.Context, token string, model lynxmodelerDtos.ModelDto, format string) (string, error) {
	if _, err := handlerStruct.authenticate(token); err != nil {
		return "", err
	}
	selected, known := exportFormats[format]
	if !known {
		return "", errUnknownExportFormat.With("format", format)
	}
	return writeExport(callContext, model.Name, selected, func(path string) ([]byte, error) {
		return exportContent(format, path, model)
	})
}

func (handlerStruct *LynxModelerHandlerStruct) ExportDataDictionary(callContext context.Context, token string, model lynxmodelerDtos.ModelDto, labels lynxmodelerDtos.DataDictionaryLabelsDto) (string, error) {
	if _, err := handlerStruct.authenticate(token); err != nil {
		return "", err
	}
	htmlFormat := exportFormat{filter: htmlFileFilter, extension: htmlExtension}
	return writeExport(callContext, model.Name, htmlFormat, func(string) ([]byte, error) {
		page, err := lynxmodelerFunctions.GenerateDataDictionary(model, labels)
		return []byte(page), err
	})
}
