<script>
"use strict";

fluid.def("sw.profilePage.friend", {
    $layers: "fluid.component",
    account: null,
    handle: "$compute:sw.graffiti.handle({profilePage}.connection, {self}.account)",
    profile: "$compute:sw.profilePage.lookup({profilePage}.friendProfiles, {self}.account)",
    displayName: "$compute:sw.profilePage.friendName({self}.profile, {self}.handle)",
    atHandle: "$compute:sw.profilePage.atHandle({self}.handle)",
    pictureAlt: "$compute:sw.profilePage.friendPictureAlt({self}.displayName)",
    picture: "$compute:sw.profilePage.picture({profilePage}.connection, {self}.profile.value)",
    href: "$compute:sw.profilePage.friendPageHref({self}.handle)",
    visitLabel: "$compute:sw.profilePage.visitLabel({self}.displayName)",
    view: {
        $component: {
            $layers: "fluid.templateViewComponent",
            template: `<a class="connection-person" href="@{href}" aria-label="@{visitLabel}">
                <div class="connection-photo">
                    <img @if="picture" src="@{picture}" alt="@{pictureAlt}">
                    <span @else aria-hidden="true">👤</span>
                </div>
                <strong>@{displayName}</strong>
                <span class="connection-details"><span>@{displayName}</span> <span>@{atHandle}</span></span>
            </a>`
        }
    }
});
</script>
