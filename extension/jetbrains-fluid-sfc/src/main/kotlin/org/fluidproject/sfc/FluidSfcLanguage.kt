package org.fluidproject.sfc

import com.intellij.ide.highlighter.HtmlFileType
import com.intellij.lang.Language
import com.intellij.lang.html.HTMLLanguage
import com.intellij.lang.html.HTMLParserDefinition
import com.intellij.psi.FileViewProvider
import com.intellij.psi.PsiFile
import com.intellij.psi.impl.source.html.HtmlFileImpl
import com.intellij.psi.tree.IFileElementType

/**
 * Infusion's Single File Component, read as a dialect of HTML: its <script> is JavaScript and its <style> CSS, as HTML's
 * own support embeds them, and its <template> is HTML holding Infusion's interpolations, @{...}, which HTML reads as text
 */
object FluidSfcLanguage : Language(HTMLLanguage.INSTANCE, "FluidSFC") {
    private fun readResolve(): Any = FluidSfcLanguage
    override fun getDisplayName() = "Fluid SFC"
}

/** The file type of an SFC, assigned to a .vue file only by FluidSfcFileTypeOverrider */
class FluidSfcFileType private constructor() : HtmlFileType(FluidSfcLanguage) {
    override fun getName() = "Fluid SFC"
    override fun getDescription() = "Infusion Single File Component"
    override fun getDefaultExtension() = "vue"

    companion object {
        @JvmField
        val INSTANCE = FluidSfcFileType()
    }
}

/** HTML's parser, making files of the SFC's own element type, so that its language is the SFC's */
class FluidSfcParserDefinition : HTMLParserDefinition() {
    override fun getFileNodeType(): IFileElementType = FILE

    override fun createFile(viewProvider: FileViewProvider): PsiFile = HtmlFileImpl(viewProvider, FILE)

    companion object {
        val FILE = IFileElementType(FluidSfcLanguage)
    }
}
