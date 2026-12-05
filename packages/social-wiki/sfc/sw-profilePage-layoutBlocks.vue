<script>
"use strict";

fluid.def("sw.profilePage.layoutBlocks", {
    $layers: ["fluid.component", "fluid.withEditing", "fluid.blockEditor"],
    // The material this holds - "header", "left" or "right"
    material: null,
    // A view of the material, through which the block editor's own writes reach the page's materials
    editSource: {
        $lens: {
            source: "{profilePage}.materials",
            path: "{self}.material",
            forward: "sw.profilePage.bioText({0})",
            backward: "fluid.identity({0})"
        }
    },
    renderer: "swPageMarkdown",
    blockEditing: "{profilePage}.editing",
    setText: "$method:sw.profilePage.setMaterial({profilePage}, {self}.material, {0})",
    // A block in hand shows the material in the layout's source view, its lines brought into view
    focused: "$method:sw.profilePage.layoutFocused({profilePage}, {self}.material, {0})",
    host: {
        $bindable: {
            bind: "sw.profilePage.hostBlockEdits({self}.view.renderedContainer, {self}.setText, {profilePage}.dropIntoBlocks, {self}.focused)",
            unbind: "sw.profilePage.unhostBlockEdits({boundValue})"
        }
    },
    view: {
        $component: {
            $layers: "fluid.templateViewComponent",
            verbatim: true
        }
    }
});
</script>
