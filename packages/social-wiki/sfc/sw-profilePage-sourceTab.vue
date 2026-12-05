<script>
"use strict";

fluid.def("sw.profilePage.sourceTab", {
    $layers: "fluid.component",
    tab: null,
    label: "{self}.tab.label",
    material: "{self}.tab.material",
    chosen: "{self}.tab.chosen",
    view: {
        $component: {
            $layers: "fluid.templateViewComponent",
            template: `<button type="button" class="source-tab" data-material="@{material}" aria-pressed="@{chosen}"
                @onclick="{profilePage}.chooseSource({0})">@{label}</button>`
        }
    }
});
</script>
