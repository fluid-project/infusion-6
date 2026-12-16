package org.fluidproject.sfc

import com.google.gson.JsonParser
import com.intellij.execution.configurations.GeneralCommandLine
import com.intellij.execution.process.CapturingProcessHandler
import com.intellij.lang.annotation.AnnotationHolder
import com.intellij.lang.annotation.ExternalAnnotator
import com.intellij.lang.annotation.HighlightSeverity
import com.intellij.openapi.diagnostic.logger
import com.intellij.openapi.util.TextRange
import com.intellij.psi.PsiFile
import java.io.File
import java.nio.charset.StandardCharsets
import java.nio.file.Files

/**
 * Lint an SFC with fluid-lint, as its project's fluid-ide.json configures it, by running node over the text in the
 * editor - see fluid-lint-runner.mjs. Run by the daemon off the UI thread, after each pause in typing
 */
class FluidLintAnnotator : ExternalAnnotator<FluidLintAnnotator.Input, List<FluidLintAnnotator.Diagnostic>>() {

    data class Input(val text: String, val config: FluidProjectConfig, val lint: FluidProjectConfig.LintConfig)

    data class Diagnostic(val from: Int, val to: Int, val severity: String, val message: String)

    override fun collectInformation(file: PsiFile): Input? {
        val virtualFile = file.viewProvider.virtualFile
        val config = FluidProjectConfig.forFile(virtualFile)
        val lint = config?.lint
        return if (config != null && config.sfc && lint != null) Input(file.text, config, lint) else null
    }

    override fun doAnnotate(input: Input): List<Diagnostic> {
        val command = GeneralCommandLine(input.lint.node, runner.absolutePath, input.config.root.path, input.lint.module)
            .withWorkDirectory(input.config.root.path)
            .withCharset(StandardCharsets.UTF_8)
        val handler = CapturingProcessHandler(command)
        handler.processInput.use { it.write(input.text.toByteArray(StandardCharsets.UTF_8)) }
        val output = handler.runProcess(TIMEOUT_MS)
        return if (output.exitCode == 0 && !output.isTimeout) {
            JsonParser.parseString(output.stdout).asJsonArray.map {
                val record = it.asJsonObject
                Diagnostic(record.get("from").asInt, record.get("to").asInt, record.get("severity").asString, record.get("message").asString)
            }
        } else {
            log.warn("fluid-lint failed on running " + command.commandLineString + ": " + output.stderr)
            emptyList()
        }
    }

    override fun apply(file: PsiFile, diagnostics: List<Diagnostic>, holder: AnnotationHolder) {
        val length = file.textLength
        diagnostics.forEach { diagnostic ->
            val from = diagnostic.from.coerceIn(0, length)
            val to = diagnostic.to.coerceIn(from, length)
            val severity = when (diagnostic.severity) {
                "error" -> HighlightSeverity.ERROR
                "warning" -> HighlightSeverity.WARNING
                else -> HighlightSeverity.WEAK_WARNING
            }
            // fluid-lint's offsets count UTF-16 code units, as the editor's do
            holder.newAnnotation(severity, "fluid-lint: " + diagnostic.message)
                .range(TextRange(from, to))
                .create()
        }
    }

    companion object {
        private val log = logger<FluidLintAnnotator>()
        private const val TIMEOUT_MS = 10_000

        // The runner, copied once from the plugin's resources to a file node can run
        private val runner: File by lazy {
            val file = Files.createTempFile("fluid-lint-runner", ".mjs").toFile()
            file.deleteOnExit()
            FluidLintAnnotator::class.java.getResourceAsStream("/fluid-lint-runner.mjs")!!.use { stream ->
                file.outputStream().use { stream.copyTo(it) }
            }
            file
        }
    }
}
