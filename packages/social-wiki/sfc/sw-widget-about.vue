<script>
"use strict";

// About me - the picture, name, handle and bio, edited in place by the page's owner
fluid.def("sw.widget.about", {
    $layers: "fluid.component",
    // The bio - rendered from the profile, and, whilst its owner edits it, edited in place by Infusion's block
    // editor, its markdown rendered by the bio's own pipeline (swBioMarkdown), and written back by it in the
    // bio's convention, each newline a line break
    bio: {
        $component: {
            $layers: ["fluid.component", "fluid.withEditing", "fluid.blockEditor"],
            html: "{profilePage}.bioHtml",
            // A view of the profile's bio, through which the block editor's own writes to it, as it commits
            // what was typed, reach the profile - it would replace a computed member, detaching it
            editSource: {
                $lens: {
                    source: "{profilePage}.graffiti.profile",
                    path: "bio",
                    forward: "sw.profilePage.bioText({0})",
                    backward: "fluid.identity({0})"
                }
            },
            renderer: "swBioMarkdown",
            blockEditing: "{profilePage}.editing",
            host: {
                $bindable: {
                    bind: "sw.profilePage.hostBlockEdits({self}.view.renderedContainer, {profilePage}.setBio, {profilePage}.dropIntoBlocks)",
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
    // The bio's markdown, beside it whilst it is edited
    bioSource: {
        $component: {
            $layers: "fluid.sourceView"
        }
    },
    showSource: "$effect:sw.profilePage.showSource({self}.bioSource.controller, {profilePage}.profile)",
    sourceChanged: "$method:sw.profilePage.setBio({profilePage}, {profilePage}.profile, {0}.detail.text)",
    dropIntoSource: "$method:sw.profilePage.dropIntoSource({profilePage}.connection, {profilePage}.session, {self}.bioSource.controller, {0})",
    view: {
        $component: {
            $layers: "fluid.templateViewComponent",
            template: `<section class="card" @onfocusout="{profilePage}.commitProfile()">
                <h2 class="section-heading">About me</h2>
                <div class="card-content">
                    <div class="avatar" @class="drag-over:@{{profilePage}.dragOver}" @ondragover.prevent="{profilePage}.dragEnter()"
                        @ondragleave="{profilePage}.dragLeave()" @ondrop.prevent="{profilePage}.dropPicture({0})">
                        <img @if="{profilePage}.picture" src="@{{profilePage}.picture}" alt="@{{profilePage}.pictureAlt}">
                        <span @else aria-hidden="true">👤</span>
                        <label @if="{profilePage}.editing" class="photo-action"><span>Change photo</span>
                            <input type="file" accept="image/*" class="visually-hidden" @onchange="{profilePage}.selectPicture({0})">
                        </label>
                    </div>
                    <h2 @if="!{profilePage}.editing" class="profile-name">@{{profilePage}.displayName}</h2>
                    <input @else class="profile-name profile-name-input" value="@{{profilePage}.graffiti.profile.name}" maxlength="100" aria-label="Name" placeholder="Ada Lovelace">
                    <p class="handle">@{{profilePage}.atHandle}</p>
                    <div class="bio" @id="bio"></div>
                    <div @if="{profilePage}.editing" class="bio-source-pane" @onfluidsourcechange="{self}.sourceChanged({0})"
                        @onfluidsourcedrop="{self}.dropIntoSource({0})">
                        <div class="bio-source" @id="bioSource"></div>
                    </div>
                    <p @if="{profilePage}.graffitiError" class="error" role="alert">@{{profilePage}.graffitiError}</p>
                </div>
            </section>`
        }
    }
});
</script>
