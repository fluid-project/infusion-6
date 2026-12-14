<script>
"use strict";

// The header of a post - the {{ if eq .Type "post" }} branches of Hugo's header.html: post metadata follows the
// title, and there is no horizontal rule.
fluid.def("beautifulWend.header.post", {
    // The type the header is presented as, naming its classes, e.g. post-heading - "post" for a page of any type the
    // site's postTypes presents as a post, e.g. "wip", so that it is styled as a post's
    type: "post",
    showRule: false,
    view: {
        $component: {
            $layers: ["fluid.sfcTemplateViewComponent", "fluid.partialViewComponent"],
            // Hugo places the metadata *inside* the <h1>, at its end
            relativeContainer: "last: .ponder-title"
        }
    },
    postMeta: {
        $component: {
            $layers: "beautifulWend.postMeta",
            page: "{document}.page"
        }
    }
});
</script>

<template>
    <span @id="postMeta"></span>
</template>
