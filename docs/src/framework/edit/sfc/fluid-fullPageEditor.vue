<script>
"use strict";

fluid.def("fluid.fullPageEditor", {
    $layers: "fluid.component",
    $importMap: {
        "fluid.editorRoot": "%fluid-edit/sfc/fluid-editorRoot.vue",
        "fluid.editor": "%fluid-edit/sfc/fluid-editor.vue",
        "fluid.editor.layerList": "%fluid-edit/sfc/fluid-editor-layerList.vue",
        "fluid.editor.menu": "%fluid-edit/sfc/fluid-editor-menu.vue",
        "fluid.editor.editorsPane": "%fluid-edit/sfc/fluid-editor-editorsPane.vue",
        "fluid.editor.historyPane": "%fluid-edit/sfc/fluid-editor-historyPane.vue",
        "fluid.editor.substratePane": "%fluid-edit/sfc/fluid-editor-substratePane.vue",
        "fluid.codemirror": "%fluid-edit/sfc/fluid-codemirror.vue",
        "fluid.resizeBar": "%infusion-6/src/components/sfc/fluid-resizeBar.vue"
    },
    // Expects: html from creator, and body as container
    editorVisible: false,
    editButton: {
        $component: {
            $layers: "fluid.component",
            view: {
                $component: {
                    $layers: "fluid.templateViewComponent",
                    elideParent: true,
                    template: `<button class="fl-editor-edit" @onclick="{fullPageEditor}.editorVisible = true">Edit</button>`,
                    targetContainer: "$compute:fluid.insertChildContainer(last, editButton, {self}.templateTree, {fullPageEditor}.view.container)"
                }
            }
        }
    },
    inspectOverlay: {
        $component: {
            $layers: "fluid.component",
            view: {
                $component: {
                    $layers: "fluid.templateViewComponent",
                    template: `<div id="fl-inspect-overlay" class="fl-inspect-overlay" @onclick="{editorRoot}.overlayClick()"><div class="fl-inspect-layer"></div></div>`,
                    targetContainer: "$compute:fluid.insertChildContainer(last, inspectOverlay, {self}.templateTree, {fullPageEditor}.view.container)"
                }
            }
        }
    },
    // Divides the document's body from the docked editor
    resizeBar: {
        $component: {
            $layers: "fluid.resizeBar",
            before: "{fullPageEditor}.view.container",
            after: "{fullPageEditor}.editorRoot.view.container",
            minBefore: 200,
            minAfter: 400,
            view: {
                $component: {
                    elideParent: true,
                    targetContainer: "$compute:fluid.insertChildContainer(after, resizeBar, {self}.templateTree, {fullPageEditor}.html, {fullPageEditor}.view.container)"
                }
            }
        }
    },
    editorRoot: {
        $component: {
            $layers: "fluid.editorRoot",
            view: {
                $component: {
                    targetContainer: "$compute:fluid.insertChildContainer(last, editorRoot, {self}.templateTree, {fullPageEditor}.html)",
                    elideParent: true
                }
            },
            editorVisible: "{fullPageEditor}.editorVisible"
        }
    },
    toggleEditorVisible: {
        $method: {
            func: self => self.editorVisible = !self.editorVisible,
            args: "{self}"
        }
    },
    rootEffect: {
        $effect: {
            func: (body, editorVisible) => body.parentElement.setAttribute("fl-docking-area-mode", editorVisible ? "right edge" : "minimized"),
            args: ["{self}.view.container", "{self}.editorVisible"]
        }
    },
    view: {
        $component: {
            $layers: "fluid.sfcTemplateViewComponent",
            // Override this definition from fluid.viewComponent so we don't obliterate the document
            renderView: "$effect:fluid.identity({self}.vTree)",
            // Since it does not render, it publishes the element it was given - see fluid.viewComponent
            container: "{self}.targetContainer"
        }
    },
    $variety: "frameworkAux"

});
</script>

<style src="%fluid-edit/css/FluidEdit.css"></style>
<template>
</template>
