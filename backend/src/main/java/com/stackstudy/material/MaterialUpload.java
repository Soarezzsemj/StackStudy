package com.stackstudy.material;

import com.stackstudy.common.error.ApiError;
import com.stackstudy.common.error.ApiException;
import com.stackstudy.common.error.ErrorCode;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.List;

/**
 * Arquivo recebido, num temporário que é apagado no {@link #close()} (fim da requisição): o
 * material nunca fica guardado. Recebe em fluxo, sem carregar o arquivo na memória, e recusa acima
 * do limite do plano ANTES de ler: pelo {@code Content-Length} declarado e, sem ele ou se ele
 * mentir, assim que o contador passa do limite.
 */
public final class MaterialUpload implements AutoCloseable {

  static final int BUFFER = 64 * 1024;

  private final Path file;
  private final long size;
  private final String sha256;

  private MaterialUpload(Path file, long size, String sha256) {
    this.file = file;
    this.size = size;
    this.sha256 = sha256;
  }

  public Path file() {
    return file;
  }

  public long size() {
    return size;
  }

  /** SHA-256 do conteúdo (liga a etapa B ao mesmo arquivo da etapa A). */
  public String sha256() {
    return sha256;
  }

  /**
   * Copia {@code body} para um temporário. {@code declaredLength} &lt; 0 = desconhecido. Lê no
   * máximo {@code maxBytes} + um buffer antes de recusar.
   */
  public static MaterialUpload receive(InputStream body, long declaredLength, long maxBytes) {
    if (declaredLength > maxBytes) {
      throw tooLarge(maxBytes);
    }
    Path tmp;
    try {
      tmp = Files.createTempFile("ss-material-", ".tmp");
    } catch (IOException ex) {
      throw new UncheckedIOException(ex);
    }
    try {
      MessageDigest digest = MessageDigest.getInstance("SHA-256");
      long total = 0;
      try (OutputStream out = Files.newOutputStream(tmp)) {
        byte[] buffer = new byte[BUFFER];
        int n;
        while ((n = body.read(buffer)) != -1) {
          total += n;
          if (total > maxBytes) {
            throw tooLarge(maxBytes);
          }
          digest.update(buffer, 0, n);
          out.write(buffer, 0, n);
        }
      }
      if (total == 0) {
        throw ApiException.invalidField("file", "must not be empty");
      }
      return new MaterialUpload(tmp, total, HexFormat.of().formatHex(digest.digest()));
    } catch (IOException ex) {
      deleteQuietly(tmp);
      throw new ApiException(ErrorCode.MALFORMED_REQUEST, "Could not read the upload");
    } catch (NoSuchAlgorithmException ex) {
      deleteQuietly(tmp);
      throw new IllegalStateException(ex);
    } catch (RuntimeException ex) {
      deleteQuietly(tmp);
      throw ex;
    }
  }

  static ApiException tooLarge(long maxBytes) {
    return new ApiException(
        ErrorCode.MATERIAL_TOO_LARGE,
        "File is larger than the plan limit",
        List.of(new ApiError.FieldProblem("file", "max " + maxBytes + " bytes")));
  }

  @Override
  public void close() {
    deleteQuietly(file);
  }

  private static void deleteQuietly(Path path) {
    try {
      Files.deleteIfExists(path);
    } catch (IOException ignored) {
      // Temporário do sistema: se não der para apagar agora, o sistema limpa depois.
      path.toFile().deleteOnExit();
    }
  }
}
