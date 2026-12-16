package org.fluidproject.sfc

import com.intellij.openapi.fileTypes.FileType
import com.intellij.openapi.fileTypes.impl.FileTypeOverrider
import com.intellij.openapi.vfs.VirtualFile

/**
 * Read a .vue file as Infusion's SFC, rather than Vue's, if a fluid-ide.json above it claims it - so that neither the
 * Vue plugin's parser nor its inspections ever see it. Asked often, and on any thread: it reads no more than the
 * configuration, once each time it changes - see FluidProjectConfig.forFile
 *
 * Note: FileTypeOverrider lies in an `impl` package, and may change between versions of the platform
 */
class FluidSfcFileTypeOverrider : FileTypeOverrider {
    override fun getOverriddenFileType(file: VirtualFile): FileType? {
        return if (!file.isDirectory && file.extension == "vue" && FluidProjectConfig.forFile(file)?.sfc == true) {
            FluidSfcFileType.INSTANCE
        } else {
            null
        }
    }
}
