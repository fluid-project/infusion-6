<script>
"use strict";

fluid.def("fluid.editor.editorsPane", {
    tabs: {
        $component: {
            $layers: "fluid.component",
            $for: {
                source: "{fluid.editorRoot}.openLayerTabs",
                valueAs: "layerRec"
            },
            layerName: "{self}.layerRec.layerName",
            colour: "{self}.layerRec.colour",
            isActive: {
                $compute: {
                    func: (layerName, activeLayerTab) => layerName === activeLayerTab,
                    args: ["{self}.layerName", "{fluid.editorRoot}.activeLayerTab"]
                }
            },
            view: {
                $component: {
                    $layers: "fluid.templateViewComponent",
                    template: `
<div class="fl-editor-layer-tab fl-clickable" @class="active:@{isActive}"
    @onclick="{editorRoot}.selectedLayerTab = {self}.layerName"
    style="background-color: @{colour}">@{layerName}
        <span class="fl-editor-close fl-clickable" @onclick.stop="{editorRoot}.closeLayerTab({self}.layerName)">
            <span class="mdi mdi-close"></span>
        </span>
</div>`
                }
            }
        }
    },
    editorHolders: {
        $component: {
            $layers: ["fluid.editor", "{self}.layerRec.editorModeLayer"],
            $for: {
                source: "{fluid.editorRoot}.openLayerTabs",
                valueAs: "layerRec"
            }
        }
    },
    $variety: "frameworkAux"
});
</script>

<template>
    <div class="fl-editor-editors-pane">
        <div @id="tabs" class="fl-editor-layer-tabs"></div>
        <div @id="editorHolders" class="fl-editor-holder">
        </div>
    </div>
</template>

<style>
    /* As tall as its tabs, and no taller - and a scrollbar beneath them when they overflow */
    .fl-editor-layer-tabs {
        display: flex;
        flex: none;
        overflow-x: auto;
    }

    .fl-editor-layer-tab {
        padding: 4px 4px 3px;
        font-size: 14px;
        white-space: nowrap;
        height: 28px;
    }

    .fl-editor-layer-tab .fl-editor-close {
        font-size: 12px;
        margin-left: 4px;
        display: inline-block;
        width: 14px;
        height: 14px;
        position: relative;
    }

    .fl-editor-layer-tab .fl-editor-close .mdi {
        display: inline-block;
        position: relative;
        left: 1px;
        bottom: 1px;
    }


    .fl-editor-layer-tab .fl-editor-close:hover {
        background: #aaa;
    }

    .fl-editor-layer-tab.active {
        border-bottom: #747a80 solid 3px;
    }

    .fl-editor-editors-pane {
        display: flex;
        flex-direction: column;
        width: 75%;
        flex: 1;
        min-height: 0;
    }

    /* Fills the pane beneath the tabs, the active editor scrolling within it */
    .fl-editor-holder {
        flex: 1;
        min-height: 0;
        display: flex;
    }
</style>
