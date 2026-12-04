package com.stackstudy.account;

import static org.assertj.core.api.Assertions.assertThat;

import com.stackstudy.support.IntegrationTest;
import org.flywaydb.core.Flyway;
import org.flywaydb.core.api.configuration.FluentConfiguration;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

/** V23: quem já existia não vê o tour; conta nova começa em PENDING. */
class OnboardingTourMigrationIntegrationTest extends IntegrationTest {

  private static final String SCHEMA = "migration_v23_check";

  @Test
  void existingUsersBecomeCompletedAndNewOnesPending() {
    DriverManagerDataSource ds =
        new DriverManagerDataSource(
            POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword());
    JdbcTemplate jdbc = new JdbcTemplate(ds);
    jdbc.execute("DROP SCHEMA IF EXISTS " + SCHEMA + " CASCADE");
    ds.setSchema(SCHEMA);
    flyway(ds).target("22").load().migrate();
    insert(jdbc, "antiga@x");

    flyway(ds).target("23").load().migrate();
    insert(jdbc, "nova@x");

    assertThat(statusOf(jdbc, "antiga@x")).isEqualTo("COMPLETED");
    assertThat(statusOf(jdbc, "nova@x")).isEqualTo("PENDING");

    jdbc.execute("DROP SCHEMA " + SCHEMA + " CASCADE");
  }

  private static void insert(JdbcTemplate jdbc, String email) {
    jdbc.update("INSERT INTO users (name, email, password_hash) VALUES ('A', ?, 'h')", email);
  }

  private static String statusOf(JdbcTemplate jdbc, String email) {
    return jdbc.queryForObject(
        "SELECT onboarding_tour_status FROM users WHERE email = ?", String.class, email);
  }

  private static FluentConfiguration flyway(DriverManagerDataSource ds) {
    return Flyway.configure().dataSource(ds).schemas(SCHEMA).locations("classpath:db/migration");
  }
}
