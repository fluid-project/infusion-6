# Placeholders and Graffiti media - two URLs which a browser cannot load

Status: comparison and notes, 2026-12-04. Arose in phase 4 of the social.wiki proof of concept - see
[../social.wiki/workplan.md](../social.wiki/workplan.md).

Infusion's placeholder data, and the media of a Graffiti application such as a social.wiki profile, each name material
by a URL in a scheme of their own. Neither URL can be loaded by a browser as it stands: it is resolved to one which can.
This report sets the two side by side, and records what was built for Graffiti media in the profile page's bio.

## 1. What each looks like

**A placeholder** is written `placeholder://{layerName}/{resourceName}`, e.g. `placeholder://my.chart/records`. Its
material is held inline in the Single File Component of the layer, in a `<placeholder name type [encoding]>` block. Being
inline, it travels with the SFC.

**A Graffiti media URL** is returned by `graffiti.postMedia`. As the local implementation (GraffitiLocal) makes it:

    graffiti:did!local!b3duZXI:8UHoy-9VQtu4pyyr3F7qb7Tv0hcjlK_5MN2IGBPjQHU

This is the scheme `graffiti:`, then the owner's DID with its colons escaped as `!`, then a random identifier. The
Graffiti API specifies only that an object's or medium's URL begins with a scheme naming the implementation which holds
it. It cites `graffiti:local:`, implementation-specific URLs for objects stored on web services (the decentralised
implementation), and, as possibilities for the future, `graffiti:solid:` and `graffiti:p2p:`. So the prefix `graffiti:` is
the one stable test of such a URL. A URL from the decentralised implementation has not been seen here.

The media is fetched by `graffiti.getMedia(url, accept)`, which in social.wiki is relayed through the kernel to the data
guard, and returns a Blob.

## 2. Side by side

| | Placeholder | Graffiti media |
|---|---|---|
| Where the bytes live | Inline in the SFC, in a `<placeholder>` block | A Graffiti server, reached through the data guard |
| How it is resolved | `fluid.resolveUrl`: a test of the scheme, then a Blob URL allocated once per resource (`fluid.resolvePlaceholderResource`) | `sw.graffiti.media`: a test of the scheme, then `getMedia`, then a data URL, cached per URL |
| Asynchrony | A promise only if the SFC of its layer is not yet parsed - otherwise at once | Always asynchronous, and may wait on the user's permission |
| Failure | An unavailable value of variety "error" if the SFC declares no such placeholder | A rejected promise, e.g. the media is gone or permission is refused |
| Who resolves it | A component bearing `fluid.withPlaceholder`, as its `fetchUrl` | An island within rendered markdown, or a page's own computation, e.g. of the avatar |
| What consumes the result | `fetch()`, in a data loader such as `fluid.jsonReader` | An `<img src>` (or `<audio src>`) |
| What is written back | The placeholder URL, never the Blob URL, which is local to the document | The Graffiti URL, never the data URL - see §3 |

The shape is shared: a URL in a scheme of its own, resolved through a registry to something a browser can load, which
is never itself written into markup or source. There is little code to share between them, but the common part could
become a `fluid.resolveUrl` which takes resolvers registered per scheme. Each would return a URL, a promise for one, or
an unavailable value, as `fluid.resolveUrl` already may for a placeholder. Graffiti's would register `graffiti:`. This
has not been done.

## 3. Graffiti media within markdown

A social.wiki profile's bio is markdown, held as a string in the profile's Graffiti object. An image in it is written
`![Portrait](graffiti:…)`, which markdown-it renders as `<img src="graffiti:…">`, which a browser fails to load. So the
renderer needs a rule for such images, and the block editor needs to write them back as they were written.

**The renderer.** `sw.markdownPipeline(options)` (`packages/social-wiki/js/sw-markdown.js`, formerly in `a-scratch/social.wiki/poc`) makes a pipeline with the
interface Infusion's static editing reads from a site's pipeline, as wend's `js/markdown.js` offers it: `make`,
`browserLibs`, `splitFrontMatter`, `segment`, `renderBody` and `renderSource`. It is configured by options:
- `markdown` - markdown-it's own options. For the bio these are `{html: false, linkify: true, breaks: true}`, as the
  original Vue page reads it. `breaks` is also declared on the pipeline, for the serialiser - see §4.
- `islandImages` - rules, each `{test, layers}`. An image whose URL a rule's `test` accepts is rendered as an island,
  `<img fluid-layers="{layers}" data-fluid-src="{url}" alt="…">`, with no `src`. For the bio, the test is
  `url => url.startsWith("graffiti:")`.

The island's component, `sw.profilePage.mediaImage` in the page, reads the URL from its element's `dataset`, fetches the
media, and writes the data URL as the image's `src`. Meanwhile the image shows its alternative text. This is the same
pattern as wend's `liveFences`, a markdown-it rule which renders a fence as an island.

**The serialiser.** `data-fluid-src` (`fluid.markdownSerializer.sourceAttribute`) is now the attribute by which a pipeline
marks an image whose `src` an island supplies:
- `fluid.markdownSerializer.imageSource` reads it, after the extension's `data-fluid-preview-of` and before `src`, so the
  image is written back with the Graffiti URL;
- `fluid.markdownSerializer.roundTrips` disregards the `src` of such an image, which is the island's, not the source's.

This follows the existing `data-fluid-preview-of`, by which the extension marks an image it previews before it is
published. That one is the editor's doing; `data-fluid-src` is the pipeline's.

**Interoperability.** The rule is another implicit contract between versions of the page. A bio written with a media
image by one version renders as a broken image in any version whose renderer has no such rule, e.g. the Vue original.
Images in the bio work across versions only if they all adopt the rule. Alternatively, a bio's images could be kept out
of its text, in a field of the profile object which older versions ignore.

## 4. The bio's line breaks

Related, and done at the same time: the bio is read with markdown-it's `breaks: true`, under which each newline within a
paragraph is a line break, where CommonMark takes it as a soft wrap. Infusion's serialiser wrote a line break as a
CommonMark hard break, a backslash ending the line. That renders the same, but is text the bio's author never wrote. The
block editor also rewrapped a paragraph spanning several source lines, which under `breaks: true` inserts line breaks
the author never made.

The serialiser now takes options (`SerializerOptions`): with `breaks: true`, a line break is written as a newline, and the
block editor never rewraps. The editor takes the option from the pipeline's own `breaks` declaration
(`fluid.blockEditor.serializerOptions`). Without it, the serialiser writes exactly as before, as wend's sites need.

## 5. Tests

- `tests/framework-tests/components/js/MarkdownSerializerTests.js`:
  - "A line break is written as a newline where each newline is a line break";
  - "An image an island resolves is written back with the URL its source gives it".
- The proof of concept's smoke test, `a-scratch/social.wiki/poc/node/smoke-test.js`: a bio with a line break and an image
  held as Graffiti media renders the line break as `<br>`, and an island showing the image, bearing its Graffiti URL and
  alternative text.
