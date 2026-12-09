import { defineConfig } from "vitest/config";
import path from "path";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "."),
    },
  },
  test: {
    environment: "node",
    // Plusieurs fichiers de test (lib/data.test.ts, app/api/admin/parts/*)
    // partagent délibérément le MÊME dossier tmp que leur store fichier
    // (os.tmpdir()/jimi-*-store) — c'est le seul moyen de tester le chemin
    // réel empruntable en dev/sandbox sans Firestore. Les exécuter en
    // parallèle (comportement par défaut de Vitest) fait courir deux
    // fichiers de test contre le même dossier en même temps, et l'un peut
    // vider le dossier au milieu d'un test de l'autre (ENOENT/404
    // intermittents). Sans fausse piste de parallélisme à l'intérieur d'un
    // fichier (chaque describe reste indépendant), désactiver seulement le
    // parallélisme ENTRE fichiers règle la course sans ralentir
    // perceptiblement une suite de ~200 tests (quelques secondes).
    fileParallelism: false,
  },
});
