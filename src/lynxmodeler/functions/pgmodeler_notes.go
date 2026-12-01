package lynxmodelerFunctions

import (
	"strconv"
	"strings"

	lynxmodelerDtos "docker-manager-go/src/lynxmodeler/dtos"
)

const (
	nameLabelType    = "name-label"
	notePrefix       = "note_"
	noteLineHeight   = 16
	notePadding      = 24
	noteDefaultWidth = 200
	textboxFontSize  = "9"
)

type dbmLabel struct {
	RefType  string      `xml:"ref-type,attr"`
	Position dbmPosition `xml:"position"`
}

type dbmTextbox struct {
	Name     string       `xml:"name,attr"`
	Width    float64      `xml:"width,attr"`
	Comment  string       `xml:"comment"`
	Position *dbmPosition `xml:"position"`
}

func edgeKey(tableID string, foreignKeyName string) string {
	return tableID + ":" + foreignKeyName
}

func (relationship dbmRelationship) nameLabelOffset() lynxmodelerDtos.PointDto {
	for _, label := range relationship.Labels {
		if label.RefType == nameLabelType {
			return lynxmodelerDtos.PointDto{X: label.Position.X, Y: label.Position.Y}
		}
	}
	return lynxmodelerDtos.PointDto{}
}

func (importer *pgModelerImport) recordLabel(relationship dbmRelationship, owner *lynxmodelerDtos.TableDto, foreignKeyName string) {
	if owner != nil && foreignKeyName != "" {
		importer.labels[edgeKey(owner.ID, foreignKeyName)] = relationship.nameLabelOffset()
		importer.colors[edgeKey(owner.ID, foreignKeyName)] = normalizedHexColor(relationship.CustomColor)
	}
}

func (importer *pgModelerImport) applyLabels() {
	for tableIndex := range importer.model.Tables {
		table := &importer.model.Tables[tableIndex]
		for foreignKeyIndex := range table.ForeignKeys {
			foreignKey := &table.ForeignKeys[foreignKeyIndex]
			if offset, labeled := importer.labels[edgeKey(table.ID, foreignKey.Name)]; labeled {
				foreignKey.Label = &offset
			}
			foreignKey.Color = importer.colors[edgeKey(table.ID, foreignKey.Name)]
		}
	}
}

func estimatedNoteHeight(text string) float64 {
	return float64(strings.Count(text, "\n")+1)*noteLineHeight + notePadding
}

func (importer *pgModelerImport) addNote(textbox dbmTextbox) {
	note := lynxmodelerDtos.NoteDto{
		Text:   strings.TrimSpace(textbox.Comment),
		Width:  textbox.Width,
		Height: estimatedNoteHeight(strings.TrimSpace(textbox.Comment)),
	}
	if note.Width <= 0 {
		note.Width = noteDefaultWidth
	}
	if textbox.Position != nil {
		note.X, note.Y = textbox.Position.X, textbox.Position.Y
	}
	normalizeNote(&note)
	importer.model.Notes = append(importer.model.Notes, note)
}

func (writer *pgModelerWriter) writeNameLabel(indent int, label *lynxmodelerDtos.PointDto) {
	if label == nil || (label.X == 0 && label.Y == 0) {
		return
	}
	writer.line(indent, "<label"+attribute("ref-type", nameLabelType)+">")
	writer.line(indent+1, "<position"+attribute("x", formatCoordinate(label.X))+attribute("y", formatCoordinate(label.Y))+"/>")
	writer.line(indent, "</label>")
}

func (writer *pgModelerWriter) writeNotes() {
	for noteIndex, note := range writer.model.Notes {
		writer.line(0, "<textbox"+attribute("name", notePrefix+strconv.Itoa(noteIndex+1))+attribute("layers", "0")+
			attribute("width", formatCoordinate(note.Width))+attribute("font-size", textboxFontSize)+">")
		writer.line(1, "<position"+attribute("x", formatCoordinate(note.X))+attribute("y", formatCoordinate(note.Y))+"/>")
		writer.line(1, "<comment> "+cdata(note.Text)+" </comment>")
		writer.line(0, "</textbox>")
		writer.line(0, "")
	}
}
