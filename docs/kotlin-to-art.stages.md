java/kotlin

```mermaid
flowchart TD
    subgraph S1["1. Code (javac/kotlinc)"]
        direction TB
        A["1a. Resources<br/>aapt2 compile + link<br/>→ R.java, resources.arsc"]
        B["1b. Code<br/>.java/.kt → javac/kotlinc<br/>→ .class"]
        A --> B
    end

    C["2. D8/R8<br/>.class → classes.dex"]
    D["3. Package<br/>dex + resources → unsigned .apk"]
    E["4. zipalign"]
    F["5. apksigner → signed .apk"]
    G["6. Install<br/>PackageManager, ART dex2oat"]
    H["7. Run<br/>Zygote → ART → Framework → Kernel"]

    B --> C --> D --> E --> F --> G --> H
```

## Where each stage lives

| #   | Stage               | Tool                                                                                                                                                                                                                                                                                                                                            |
| --- | ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1a  | Resources           | `aapt2 compile` + `aapt2 link` (generates `R.java`, `resources.arsc`)                                                                                                                                                                                                                                                                           |
| 1b  | Code                | `javac` or `kotlinc`, needs `R.java` from 1a                                                                                                                                                                                                                                                                                                    |
| 2   | D8/R8               | `.class` to `classes.dex`; R8 also shrinks and obfuscates                                                                                                                                                                                                                                                                                       |
| 3   | Package             | dex + resources zipped into an unsigned `.apk` (Gradle's package task)                                                                                                                                                                                                                                                                          |
| 4-5 | zipalign, apksigner | `zipalign` runs before `apksigner`: any change to the APK after `apksigner` signs it invalidates the signature. (The opposite order, align after signing, applies only to `jarsigner`, which is not recommended.) Sources: [apksigner](https://developer.android.com/tools/apksigner), [zipalign](https://developer.android.com/tools/zipalign) |
| 6   | Install             | `PackageManager`; `dex2oat` compiles ahead of time, often profile-guided and sometimes later at idle                                                                                                                                                                                                                                            |
| 7   | Run                 | Zygote forks the process, ART runs the dex, the app calls the Framework, which calls the kernel                                                                                                                                                                                                                                                 |

## Difference from the TypeScript flow

Step numbers match [typscript-to-art.stages.md](typscript-to-art.stages.md).

- Step 1 is two tracks here: `aapt2` resources, then `javac`/`kotlinc` code. In the TypeScript flow it is one track of seven sub-steps (1.1-1.7), and there is no resources track.
- Step 3 packages dex plus resources. In the TypeScript flow it packages dex plus a generated manifest only.
- Build orchestration is Gradle. In the TypeScript flow `pnpm apk` calls the tools directly.
- Steps 2 and 4-7 are the same.
