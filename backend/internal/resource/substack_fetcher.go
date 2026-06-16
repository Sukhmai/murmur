package resource

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"

	resourcev1 "github.com/sukhmai/take/internal/gen/resource/v1"
	"google.golang.org/protobuf/encoding/protojson"
)

// SubstackFetcher implements Fetcher for *.substack.com/p/ URLs.
// It calls the public Substack API (no key required).
type SubstackFetcher struct {
	httpClient *http.Client
}

func NewSubstackFetcher() *SubstackFetcher {
	return &SubstackFetcher{
		httpClient: &http.Client{Timeout: 10 * time.Second},
	}
}

// Fetch implements Fetcher.
func (f *SubstackFetcher) Fetch(ctx context.Context, resourceURL string) (json.RawMessage, error) {
	subdomain, slug, err := parseSubstackURL(resourceURL)
	if err != nil {
		return nil, err
	}

	apiURL := "https://" + subdomain + ".substack.com/api/v1/posts/" + slug

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, apiURL, nil)
	if err != nil {
		return nil, fmt.Errorf("substack: build request: %w", err)
	}
	req.Header.Set("Accept", "application/json")

	resp, err := f.httpClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("substack: request: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		b, _ := io.ReadAll(resp.Body)
		return nil, fmt.Errorf("substack: API returned %d: %s", resp.StatusCode, b)
	}

	var data struct {
		Title             string  `json:"title"`
		Subtitle          string  `json:"subtitle"`
		TruncatedBodyText string  `json:"truncated_body_text"`
		CoverImage        *string `json:"cover_image"`
		CanonicalURL      string  `json:"canonical_url"`
		PublishedBylines  []struct {
			Name string `json:"name"`
		} `json:"publishedBylines"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&data); err != nil {
		return nil, fmt.Errorf("substack: decode response: %w", err)
	}

	var coverURL string
	if data.CoverImage != nil {
		coverURL = *data.CoverImage
	}
	var authorName string
	if len(data.PublishedBylines) > 0 {
		authorName = data.PublishedBylines[0].Name
	}
	canonicalURL := data.CanonicalURL
	if canonicalURL == "" {
		canonicalURL = resourceURL
	}

	meta := &resourcev1.SubstackPostMetadata{
		Title:           data.Title,
		AuthorName:      authorName,
		PublicationName: substackPublicationName(subdomain),
		CoverUrl:        coverURL,
		CanonicalUrl:    canonicalURL,
		Subtitle:        data.Subtitle,
		BodyText:        data.TruncatedBodyText,
	}
	return protojson.Marshal(meta)
}

// parseSubstackURL extracts the subdomain and post slug from a URL of the
// form https://{subdomain}.substack.com/p/{slug}.
func parseSubstackURL(rawURL string) (subdomain, slug string, err error) {
	u, err := url.Parse(rawURL)
	if err != nil {
		return "", "", fmt.Errorf("substack: parse URL: %w", err)
	}
	parts := strings.SplitN(u.Hostname(), ".", 2)
	if len(parts) != 2 {
		return "", "", fmt.Errorf("substack: unexpected host %q", u.Hostname())
	}
	subdomain = parts[0]

	after, ok := strings.CutPrefix(u.Path, "/p/")
	if !ok || after == "" {
		return "", "", fmt.Errorf("substack: no post slug in path %q", u.Path)
	}
	slug = strings.SplitN(after, "/", 2)[0]
	return subdomain, slug, nil
}

// substackPublicationName converts a subdomain like "lenny-rachitsky" to
// "Lenny Rachitsky".
func substackPublicationName(subdomain string) string {
	words := strings.Split(subdomain, "-")
	for i, w := range words {
		if len(w) > 0 {
			words[i] = strings.ToUpper(w[:1]) + w[1:]
		}
	}
	return strings.Join(words, " ")
}
