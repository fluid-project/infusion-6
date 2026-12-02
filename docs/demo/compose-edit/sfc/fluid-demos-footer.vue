<script>
"use strict";

fluid.def("fluid.demos.footer", {
    view: {
        $component: {
            elideParent: false
        }
    }
});
</script>
<template>
    <footer>
        <div class="container">

            <div class="row">
                <div class="col-lg-8 col-lg-offset-2 col-md-10 col-md-offset-1">
                    <p class="credits copyright text-muted">
                        <a href="../../">Antranig Basman</a>
                        &nbsp;©
                        2025
                    </p>
                    <p class="credits theme-by text-muted">
                        <a href="https://gohugo.io">Hugo v0.121.0</a> powered &nbsp;•&nbsp; Theme <a href="https://github.com/halogenica/beautifulhugo">Beautiful Hugo</a> adapted from <a href="https://deanattali.com/beautiful-jekyll/">Beautiful Jekyll</a> &nbsp;•&nbsp; further <a href="../../term/lithification">lithified</a> by Boz
                    </p>
                </div>
            </div>
        </div>
    </footer>
</template>
