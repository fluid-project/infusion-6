<script>
"use strict";

// One of the owner's mixtapes
fluid.def("sw.profilePage.mixtape", {
    $layers: "fluid.component",
    mixtape: null,
    title: "{self}.mixtape.value.title",
    mixedOn: "$compute:sw.profilePage.mixedOn({self}.mixtape)",
    mixedOnLabel: "$compute:sw.profilePage.mixedOnLabel({self}.mixedOn)",
    audio: "$compute:sw.profilePage.audio({profilePage}.connection, {self}.mixtape)",
    playLabel: "$compute:sw.profilePage.playLabel({self}.title)",
    view: {
        $component: {
            $layers: "fluid.templateViewComponent",
            template: `<article class="mixtape">
                <h3>@{title}</h3>
                <time @if="mixedOn" datetime="@{mixedOn}">Mixed on @{mixedOnLabel}</time>
                <audio @if="audio" controls="" preload="none" src="@{audio}" aria-label="@{playLabel}"></audio>
                <p @else class="note">Loading audio…</p>
            </article>`
        }
    }
});
</script>
