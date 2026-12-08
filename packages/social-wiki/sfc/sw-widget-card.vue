<script>
"use strict";

// A card of the owner's own - a title, and a body of free markdown, edited in place whilst the page is edited by
// a block editor of its own, nested within its column's. What it holds is written into its element's potentia,
// in its column's markdown, as the column's block editor saves a widget which is left - so that it is held in
// the page's materials, and rebuilt with the page
fluid.def("sw.widget.card", {
    $layers: "fluid.component",
    content: {title: "", body: ""},
    // The body a fresh card is given from the palette - see sw.profilePage's palette. Clicked into, it is selected
    // whole, so that what is first typed takes its place
    placeholder: "Write here",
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
            selectPlaceholder: {
                $bindable: {
                    bind: "sw.widget.card.bindPlaceholder({self}.view.renderedContainer, {card}.placeholder)",
                    unbind: "sw.widget.card.unbindPlaceholder({boundValue})"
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

/**
 * Select the whole of a block of a card's body which holds nothing but its placeholder, as it is focused - so that what
 * is first typed replaces it, rather than being added to it. Selected once the browser has placed the caret, as the
 * press which focused it ends
 * @param {Element} container - The body's container
 * @param {String} placeholder - The placeholder's text
 * @return {Object} What is bound, `{container, listener}`
 */
sw.widget.card.bindPlaceholder = (container, placeholder) => {
    const listener = event => {
        const editable = event.target.nodeType === 1 ? event.target.closest("[data-fluid-block=\"editable\"]") : null;
        if (editable && container.contains(editable) && editable.textContent.trim() === placeholder) {
            setTimeout(() => {
                if (document.activeElement === editable && editable.textContent.trim() === placeholder) {
                    const range = document.createRange();
                    range.selectNodeContents(editable);
                    const selection = document.getSelection();
                    selection.removeAllRanges();
                    selection.addRange(range);
                }
            }, 0);
        }
    };
    container.addEventListener("focusin", listener);
    return {container, listener};
};

sw.widget.card.unbindPlaceholder = ({container, listener}) => {
    container.removeEventListener("focusin", listener);
};
</script>
