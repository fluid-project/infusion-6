<script>
"use strict";

fluid.def("sw.widget.trust", {
    $layers: "fluid.component",
    view: {
        $component: {
            $layers: "fluid.templateViewComponent",
            template: `<section class="card trust-card">
                <h2>Trust</h2>
                <div class="card-content">
                    <button type="button" class="trust-button" aria-pressed="@{{profilePage}.trusted}" disabled="@{{profilePage}.trustDisabled}" @onclick="{profilePage}.toggleTrust()">@{{profilePage}.trustLabel}</button>
                </div>
            </section>`
        }
    }
});
</script>
