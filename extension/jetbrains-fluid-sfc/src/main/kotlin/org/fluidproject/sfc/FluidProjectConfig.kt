package org.fluidproject.sfc

import com.google.gson.JsonObject
import com.google.gson.JsonParser
import com.intellij.openapi.vfs.VirtualFile
import java.util.concurrent.ConcurrentHashMap

/**
 * A project's opting in, read from the fluid-ide.json nearest a file, in its directory or any above it:
 *
 *     {
 *         "sfc": true,
 *         "lint": {"node": "node", "module": "@fluid-project/fluid-lint"}
 *     }
 *
 * `sfc` claims the .vue files beneath it as Infusion's SFCs. `lint.module` is resolved from the directory holding the
 * configuration, as node resolves it, and `lint.node` names the node run - both optional, defaulting as above. Without
 * `lint`, or with `"lint": false`, the SFCs are read but not linted
 */
data class FluidProjectConfig(val root: VirtualFile, val sfc: Boolean, val lint: LintConfig?) {
    data class LintConfig(val node: String, val module: String)

    companion object {
        const val FILE_NAME = "fluid-ide.json"

        // By the path of each configuration file read, with the modification stamp it was read at
        private val cache = ConcurrentHashMap<String, Pair<Long, FluidProjectConfig?>>()

        /**
         * Find the configuration governing a file - that nearest it. Called whenever a file's type is asked, so it
         * reads a configuration only once each time it changes
         * @param file - The file
         * @return The configuration, or null if none governs it, or it can't be read
         */
        fun forFile(file: VirtualFile): FluidProjectConfig? {
            var dir = file.parent
            var found: VirtualFile? = null
            while (dir != null && found == null) {
                found = dir.findChild(FILE_NAME)
                dir = dir.parent
            }
            return found?.let { read(it) }
        }

        private fun read(configFile: VirtualFile): FluidProjectConfig? {
            val stamp = configFile.modificationStamp
            val cached = cache[configFile.path]
            return if (cached != null && cached.first == stamp) {
                cached.second
            } else {
                val parsed = try {
                    parse(configFile, JsonParser.parseString(String(configFile.contentsToByteArray(), Charsets.UTF_8)).asJsonObject)
                } catch (error: Exception) {
                    null
                }
                cache[configFile.path] = Pair(stamp, parsed)
                parsed
            }
        }

        private fun parse(configFile: VirtualFile, json: JsonObject): FluidProjectConfig {
            val lintJson = json.get("lint")
            val lint = if (lintJson != null && lintJson.isJsonObject) {
                val record = lintJson.asJsonObject
                LintConfig(record.get("node")?.asString ?: "node", record.get("module")?.asString ?: "@fluid-project/fluid-lint")
            } else if (lintJson != null && lintJson.isJsonPrimitive && !lintJson.asBoolean) {
                null
            } else {
                LintConfig("node", "@fluid-project/fluid-lint")
            }
            return FluidProjectConfig(configFile.parent, json.get("sfc")?.asBoolean ?: false, lint)
        }
    }
}
