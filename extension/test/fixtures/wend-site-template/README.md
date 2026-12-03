A stand-in for the template repository fluid-project/wend-site-template, from which the mock GitHub generates the
repository of a variant of the site - see mock-github.js. It holds the template's placeholder descriptor, which names no
editing, so that the variant's workflow doesn't build it until the extension commits the files particular to the
variant. The template's workflow and packages aren't needed, since the mock runs the workflow itself, and builds with
Infusion's own node_modules.
