<script>
"use strict";

fluid.def("sw.profilePage.paletteEntry", {
    $layers: "fluid.component",
    entry: null,
    label: "{self}.entry.label",
    layer: "{self}.entry.layer",
    dragStart: "$method:sw.profilePage.dragWidget({self}.entry, {0})",
    view: {
        $component: {
            $layers: "fluid.templateViewComponent",
            template: `<span class="palette-entry" draggable="true" data-layer="@{layer}" @ondragstart="{self}.dragStart({0})">@{label}</span>`
        }
    }
});
</script>
