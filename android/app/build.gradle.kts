plugins {
    id("com.android.application")
}
// Push (Firebase) só entra com o google-services.json, que o GitHub Actions escreve a partir do segredo.
if (file("google-services.json").exists()) apply(plugin = "com.google.gms.google-services")

// Endereço do site que o app abre: a variável RESENHA_URL do repositório (a mesma do app de Windows).
val siteUrl = System.getenv("RESENHA_URL")?.trim()?.trimEnd('/')?.takeIf { it.startsWith("https://") }
    ?: error("Defina RESENHA_URL com o endereço https do site (ex.: https://resenha.seudominio.com.br)")
val build = (System.getenv("VERSION_CODE") ?: "1").toInt()

android {
    namespace = "br.resenha.app"
    compileSdk = 35

    defaultConfig {
        applicationId = "br.resenha.app"
        minSdk = 29
        // 35 liga a tela de ponta a ponta à força e o site ficaria embaixo da barra de status
        targetSdk = 34
        versionCode = build
        versionName = "1.0.$build"
        buildConfigField("String", "SITE_URL", "\"$siteUrl\"")
    }
    buildFeatures {
        buildConfig = true
    }

    signingConfigs {
        // A mesma chave sempre: com outra, o Android não deixa atualizar por cima (veja DEPLOY.md).
        create("release") {
            System.getenv("ANDROID_KEYSTORE")?.let { storeFile = file(it) }
            storePassword = System.getenv("ANDROID_KEYSTORE_PASSWORD")
            keyAlias = "resenha"
            keyPassword = System.getenv("ANDROID_KEYSTORE_PASSWORD")
            storeType = "pkcs12"
        }
    }
    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.getByName("release")
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

dependencies {
    implementation("androidx.webkit:webkit:1.12.1")
    implementation("com.google.firebase:firebase-messaging:24.1.0")
}
