<script>
"use strict";

// An image within the bio held as Graffiti media - the island the bio's pipeline renders for it, which
// fetches the media and shows it as a data URL. Until it has, the image shows its alternative text
fluid.def("sw.profilePage.mediaImage", {
    $layers: "fluid.component",
    // The island's element's data-fluid-src
    url: "{self}.dataset.fluidSrc",
    src: "$compute:sw.profilePage.imageMedia({profilePage}.connection, {self}.url)",
    view: {
        $component: {
            $layers: "fluid.templateViewComponent",
            template: `<img src="@{src}">`
        }
    }
});
</script>
