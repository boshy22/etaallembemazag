Android wrapper for the existing GitHub Pages site.
Copy the CONTENTS of this archive into the root of the repository (including .github).
Do not replace index.html or existing website files.
The app loads https://boshy22.github.io/etaallembemazag/ over the internet.
Check that this is your working Pages URL; if different, edit HOME and the host/path in MainActivity.java.
Build: GitHub repository > Actions > Build Android APK > Run workflow.
After success open the run > Artifacts > EtaallemBemazag-APK (ZIP containing app-debug.apk).
This is a debug APK for direct testing, not a Play Store release.
