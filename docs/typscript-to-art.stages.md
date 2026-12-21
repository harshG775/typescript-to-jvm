typescript

```mermaid
flowchart TD
    subgraph S1["1. Code (replaces javac/kotlinc)"]
        direction TB
        A["1.1 TypeScript source<br/>src/main.ts"]
        B["1.2 Subset check<br/>(planned)"]
        C["1.3 Parse + typecheck<br/>typescript package"]
        D["1.4 HIR<br/>classes, methods,<br/>resolved Java overloads"]
        E["1.5 LIR<br/>JVM types, boxing,<br/>call descriptors"]
        F["1.6 Codegen<br/>labels, max_stack, try/catch"]
        G["1.7 ClassWriter<br/>.class, version 50"]
        A --> B --> C --> D --> E --> F --> G
    end

    H["2. D8<br/>.class → classes.dex"]
    I["3. Package<br/>manifest + dex → unsigned .apk"]
    J["4. zipalign"]
    K["5. apksigner → signed .apk"]
    L["6. Install<br/>PackageManager, ART dex2oat"]
    M["7. Run<br/>Zygote → ART → Framework → Kernel"]

    G --> H --> I --> J --> K --> L --> M
```

## Where each stage lives

| #   | Stage               | Where                                                                                                                                                                                                                                                                                                |
| --- | ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1.1 | TypeScript source   | `src/main.ts`, written in our static subset                                                                                                                                                                                                                                                          |
| 1.2 | Subset check        | planned; rules modeled on the ArkTS cookbook                                                                                                                                                                                                                                                         |
| 1.3 | Parse + typecheck   | `ts2jvm/src/frontend/compile-file.ts`                                                                                                                                                                                                                                                                |
| 1.4 | HIR                 | `frontend/lower-ts-to-hir.ts`, `type-registry.ts`; reads Java signatures from `android.jar`                                                                                                                                                                                                          |
| 1.5 | LIR                 | `middle/lower-hir-to-lir.ts`                                                                                                                                                                                                                                                                         |
| 1.6 | Codegen             | `backend/codegen.ts`, `classfile/code-builder.ts`                                                                                                                                                                                                                                                    |
| 1.7 | ClassWriter         | `classfile/class-writer.ts`                                                                                                                                                                                                                                                                          |
| 2   | D8                  | `android/sdk.ts` (`d8`); takes `android.jar` as its library                                                                                                                                                                                                                                          |
| 3   | Package             | `android/build-apk.ts`: `aapt2 link` with a generated manifest, then `jar --update` adds `classes.dex`                                                                                                                                                                                               |
| 4-5 | zipalign, apksigner | `android/build-apk.ts`: `zipalign` first, then `apksigner sign` with the debug keystore, then `apksigner verify`. Nothing touches the APK after signing, as the [apksigner](https://developer.android.com/tools/apksigner) and [zipalign](https://developer.android.com/tools/zipalign) docs require |
| 6   | Install             | `pnpm install:device` (`adb install`)                                                                                                                                                                                                                                                                |
| 7   | Run                 | Android, not our code                                                                                                                                                                                                                                                                                |

`android.jar` is read on demand (`android/jar.ts`, `classfile/reader.ts`).

## Difference from the Kotlin/Java flow

Step numbers match [kotlin-to-art.stages.md](kotlin-to-art.stages.md).

- Step 1 replaces `javac`/`kotlinc` (1b there). Our compiler writes the `.class` files itself, in seven sub-steps.
- There is no resources track (1a there): no `R.java` and no `aapt2 compile`. `aapt2 link` in step 3 only wraps a generated manifest into an APK skeleton.
- The launcher Activity stub is generated by our own `ClassWriter`, and calls the TS `main()`.
- No Gradle. `pnpm apk` drives D8, aapt2, zipalign and apksigner directly.
- Steps 2-7 are the standard Android flow.
