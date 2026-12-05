<script>
"use strict";

// The page's owner's name, e.g. for the masthead - edited in place whilst its owner edits the page live, as the name of
// About me is, writing the profile's name
fluid.def("sw.widget.name", {
    $layers: "fluid.component",
    view: {
        $component: {
            $layers: "fluid.templateViewComponent",
            template: `<span class="page-name-holder" @onfocusout="{profilePage}.commitProfile()"><span @if="!{profilePage}.editing" class="page-name">@{{profilePage}.displayName}</span><input
                @else class="page-name page-name-input" value="@{{profilePage}.graffiti.profile.name}" maxlength="100"
                aria-label="Your name" placeholder="Your name"></span>`
        }
    }
});
</script>

<style>
.page-name-input {
    width: 100%;
    max-width: 24ch;
    padding: 0 .2em;
    border: 0;
    border-bottom: 2px dashed currentColor;
    background: transparent;
    color: inherit;
    font: inherit;
    letter-spacing: inherit;
}

.page-name-input:focus {
    outline: 2px solid currentColor;
    outline-offset: 2px;
}
</style>
