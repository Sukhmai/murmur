package resource

import (
	"fmt"
	"slices"
	"strings"
)

// Source identifies where a resource originates.
// Validation lives here at the application layer; the DB stores a plain TEXT column.
type Source string

const (
	SourceGeneric    Source = "generic"
	SourceSpotify    Source = "spotify"
	SourceYouTube    Source = "youtube"
	SourceLetterboxd Source = "letterboxd"
	SourceGoodreads  Source = "goodreads"
	SourceX          Source = "x"
	SourceWikipedia  Source = "wikipedia"
	SourceSteam      Source = "steam"
	SourceSubstack   Source = "substack"
)

// knownSources is the single allow-list that drives parseSource. Add new
// Source constants here to keep them in sync.
var knownSources = []Source{
	SourceGeneric, SourceSpotify, SourceYouTube, SourceLetterboxd, SourceGoodreads, SourceX, SourceWikipedia, SourceSteam, SourceSubstack,
}

// DetectSource derives a Source from a URL. Always returns a valid Source,
// falling back to SourceGeneric for unrecognised hosts.
func DetectSource(rawURL string) Source {
	switch {
	case strings.Contains(rawURL, "open.spotify.com"):
		return SourceSpotify
	case strings.Contains(rawURL, "youtube.com") || strings.Contains(rawURL, "youtu.be"):
		return SourceYouTube
	case strings.Contains(rawURL, "letterboxd.com") || strings.Contains(rawURL, "boxd.it"):
		return SourceLetterboxd
	case strings.Contains(rawURL, "goodreads.com"):
		return SourceGoodreads
	case strings.Contains(rawURL, "twitter.com") || strings.Contains(rawURL, "x.com") || strings.Contains(rawURL, "t.co"):
		return SourceX
	case strings.Contains(rawURL, ".wikipedia.org"):
		return SourceWikipedia
	case strings.Contains(rawURL, "store.steampowered.com") || strings.Contains(rawURL, "s.team"):
		return SourceSteam
	case strings.Contains(rawURL, ".substack.com"):
		return SourceSubstack
	default:
		return SourceGeneric
	}
}

// parseSource is used internally by the worker when reading a source value
// back from the DB. Returns an error if the stored value is unrecognised —
// that indicates a deployment skew worth surfacing.
func parseSource(s string) (Source, error) {
	src := Source(s)
	if slices.Contains(knownSources, src) {
		return src, nil
	}
	return "", fmt.Errorf("resource: unknown source %q stored in DB", s)
}
