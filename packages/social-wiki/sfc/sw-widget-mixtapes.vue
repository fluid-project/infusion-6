<script>
"use strict";

fluid.def("sw.widget.mixtapes", {
    $layers: "fluid.component",
    mixtapeList: {
        $component: {
            $layers: "sw.profilePage.mixtape",
            $for: {source: "{profilePage}.mixtapes", valueAs: "mixtape"}
        }
    },
    view: {
        $component: {
            $layers: "fluid.templateViewComponent",
            template: `<section class="card">
                <h2 class="section-heading">Mixtapes</h2>
                <div class="card-content">
                    <p @if="!{profilePage}.hasMixtapes" class="note">No mixtapes yet.</p>
                    <div class="mixtape-list" @id="mixtapeList"></div>
                </div>
            </section>`
        }
    }
});
</script>
