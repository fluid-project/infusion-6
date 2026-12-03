<script>
"use strict";

// giscus comments - adds to every page the script which shows the discussion beautifulWend.comments.giscus names, so
// that a page shows it whether or not it boots Infusion - see static/js/beautifulWend-giscus.js
fluid.def("beautifulWend.feature.giscus", {
    $layers: "fluid.component",
    giscusLinkage: {
        $linkage: {
            inputLayers: ["beautifulWend.document"],
            outputLayers: ["beautifulWend.document.giscus"]
        }
    }
});
</script>
