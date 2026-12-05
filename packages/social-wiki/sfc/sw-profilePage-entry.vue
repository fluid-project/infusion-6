<script>
"use strict";

// A note in the guestbook
fluid.def("sw.profilePage.entry", {
    $layers: "fluid.component",
    entry: null,
    content: "{self}.entry.value.content",
    handle: "$compute:sw.graffiti.handle({profilePage}.connection, {self}.entry.actor)",
    href: "$compute:sw.profilePage.friendPageHref({self}.handle)",
    date: "$compute:sw.profilePage.date({self}.entry.value.time)",
    canDelete: "$compute:sw.profilePage.isAuthor({profilePage}.sessionActor, {self}.entry)",
    remove: "$method:sw.profilePage.removeEntry({self}, {profilePage})",
    view: {
        $component: {
            $layers: "fluid.templateViewComponent",
            template: `<div class="entry">
                <strong><a href="@{href}">@{handle}</a></strong>
                <small> · @{date}</small>
                <p>@{content}</p>
                <button @if="canDelete" type="button" @onclick="{self}.remove()">Delete</button>
            </div>`
        }
    }
});
</script>
