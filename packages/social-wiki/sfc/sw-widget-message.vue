<script>
"use strict";

fluid.def("sw.widget.message", {
    $layers: "fluid.component",
    view: {
        $component: {
            $layers: "fluid.templateViewComponent",
            template: `<div class="card">
                <div class="card-content">
                    <a class="message-button" href="@{{profilePage}.messageHref}">💬 Message Me</a>
                </div>
            </div>`
        }
    }
});
</script>
