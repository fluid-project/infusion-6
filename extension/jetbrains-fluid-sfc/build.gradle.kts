// A plugin for WebStorm and the other JetBrains IDEs: in a project which opts in by a fluid-ide.json, its .vue files are
// read as Infusion's Single File Components rather than as Vue's, and linted by fluid-lint - see README.md

plugins {
    id("org.jetbrains.kotlin.jvm") version "2.1.0"
    id("org.jetbrains.intellij.platform") version "2.2.1"
}

group = "org.fluidproject"
version = "0.1.0"

repositories {
    mavenCentral()
    intellijPlatform {
        defaultRepositories()
    }
}

dependencies {
    intellijPlatform {
        // WebStorm, so that JavaScript is available within the SFC's <script> - HTML alone is in every IDE
        webstorm("2024.3")
        bundledPlugin("JavaScript")
    }
}

kotlin {
    jvmToolchain(21)
}

intellijPlatform {
    pluginConfiguration {
        ideaVersion {
            sinceBuild = "243"
        }
    }
}
