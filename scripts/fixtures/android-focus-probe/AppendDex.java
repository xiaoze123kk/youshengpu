import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import java.util.zip.ZipOutputStream;

/** JBR includes javac but may omit jar.exe; use only standard Java ZIP APIs. */
public class AppendDex {
    public static void main(String[] args) throws Exception {
        Path apk = Path.of(args[0]), temporary = apk.resolveSibling("dex-appended.apk");
        try (ZipInputStream input = new ZipInputStream(Files.newInputStream(apk));
             ZipOutputStream output = new ZipOutputStream(Files.newOutputStream(temporary))) {
            for (ZipEntry entry; (entry = input.getNextEntry()) != null;) {
                output.putNextEntry(new ZipEntry(entry.getName()));
                input.transferTo(output);
                output.closeEntry();
            }
            output.putNextEntry(new ZipEntry("classes.dex"));
            Files.copy(Path.of(args[1]), output);
            output.closeEntry();
        }
        Files.move(temporary, apk, StandardCopyOption.REPLACE_EXISTING);
    }
}
