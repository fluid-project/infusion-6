<script>
"use strict";

fluid.def("sw.widget.guestbook", {
    $layers: "fluid.component",
    entries: {
        $component: {
            $layers: "sw.profilePage.entry",
            $for: {source: "{profilePage}.guestbook", valueAs: "entry"}
        }
    },
    view: {
        $component: {
            $layers: "fluid.templateViewComponent",
            template: `<section class="card">
                <h2>Guestbook ✎</h2>
                <div class="card-content">
                    <form @if="{profilePage}.session" class="guestbook-form" @onsubmit.prevent="{profilePage}.signGuestbook()">
                        <input value="@{{profilePage}.message}" maxlength="300" required="" aria-label="Guestbook message" placeholder="Leave a little note…">
                        <button type="submit">Sign guestbook</button>
                    </form>
                    <button @else type="button" class="login-button" @onclick="{profilePage}.login()">Log in to say hi</button>
                    <p @if="!{profilePage}.hasEntries" class="note">No notes yet. Be the first to say hi!</p>
                    <div class="guestbook-entries" @id="entries"></div>
                </div>
            </section>`
        }
    }
});
</script>
