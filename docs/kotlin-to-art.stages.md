java/kotlin


```mermaid
flowchart TD
    A["1a. Resources<br/>aapt2 compile + link → R.java, resources.arsc"]
    B["1b. Code<br/>.java/.kt → javac/kotlinc → .class"]
    C["2. D8/R8<br/>.class → classes.dex"]
    D["3. Package<br/>dex + resources → unsigned .apk"]
    E["4. zipalign"]
    F["5. apksigner → signed .apk"]
    G["6. Install<br/>PackageManager, ART dex2oat (AOT, profile-guided)"]
    H["7. Run<br/>Zygote forks process → ART runs dex → Framework → Kernel"]

    A --> B --> C --> D --> E --> F --> G --> H
```