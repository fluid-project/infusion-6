<script>
"use strict";

fluid.def("sw.widget.friends", {
    $layers: "fluid.component",
    friends: {
        $component: {
            $layers: "sw.profilePage.friend",
            $for: {source: "{profilePage}.connections", valueAs: "account"}
        }
    },
    view: {
        $component: {
            $layers: "fluid.templateViewComponent",
            template: `<section class="card friends-card">
                <h2 class="section-heading">Top Friends</h2>
                <div class="card-content">
                    <p @if="!{profilePage}.hasFriends" class="note">No friends yet.</p>
                    <div class="connection-grid" @id="friends"></div>
                </div>
            </section>`
        }
    }
});
</script>
