<script>
"use strict";

// A card of the owner's own - a title, and a body of free markdown, edited in place whilst the page is edited by
// a block editor of its own, nested within its column's. What it holds is written into its element's potentia,
// in its column's markdown, as the column's block editor saves a widget which is left - so that it is held in
// the page's materials, and rebuilt with the page
fluid.def("sw.widget.card", {
    $layers: "fluid.component",
    content: {title: "", body: ""},
    bodyHtml: "$compute:sw.profilePage.renderLayout({self}.content.body)",
    setBody: "$method:sw.widget.card.setBody({self}, {0})",
    body: {
        $component: {
            $layers: ["fluid.component", "fluid.withEditing", "fluid.blockEditor"],
            html: "{card}.bodyHtml",
            editSource: {
                $lens: {
                    source: "{card}.content",
                    path: "body",
                    forward: "sw.profilePage.bioText({0})",
                    backward: "fluid.identity({0})"
                }
            },
            renderer: "swPageMarkdown",
            blockEditing: "{profilePage}.editing",
            host: {
                $bindable: {
                    bind: "sw.profilePage.hostBlockEdits({self}.view.renderedContainer, {card}.setBody, {profilePage}.dropIntoBlocks)",
                    unbind: "sw.profilePage.unhostBlockEdits({boundValue})"
                }
            },
            view: {
                $component: {
                    $layers: "fluid.templateViewComponent",
                    verbatim: true
                }
            }
        }
    },
    view: {
        $component: {
            $layers: "fluid.templateViewComponent",
            template: `<section class="card user-card">
                <h2 @if="!{profilePage}.editing">@{{card}.content.title}</h2>
                <h2 @else><input class="card-title-input" value="@{{card}.content.title}" maxlength="100" aria-label="Title of the card"></h2>
                <div class="card-content"><div class="card-body" @id="body"></div></div>
            </section>`
        }
    }
});

sw.widget.card.setBody = (card, text) => {
    if (card.content.body !== text) {
        card.content.body = text;
        fluid.cell.stabilize();
    }
};
</script>
