package id.eduos.portal

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class SchoolStorageTest {

    @Test
    fun normalizeSchoolUrl_stripsQueryByDefaultForLauncherStorage() {
        val result = SchoolStorage.normalizeSchoolUrl("https://dipowagir.sch.id/login?mobileHandoff=1&mobileNext=%2Flogin")
        assertEquals("https://dipowagir.sch.id/login", result)
    }

    @Test
    fun normalizeSchoolUrl_preservesQueryWhenRequestedForAuthHandoff() {
        val result = SchoolStorage.normalizeSchoolUrl(
            "https://dipowagir.sch.id/login?mobileHandoff=1&mobileNext=%2Flogin",
            preserveQuery = true
        )
        assertEquals("https://dipowagir.sch.id/login?mobileHandoff=1&mobileNext=%2Flogin", result)
    }

    @Test
    fun normalizeSchoolUrl_preservesSaasSubdomainPathAndQueryForAuthHandoff() {
        val result = SchoolStorage.normalizeSchoolUrl(
            "https://portal.eduos.id/s/dipowagir/login?mobileHandoff=1&linkParent=AB12CD",
            preserveQuery = true
        )
        assertEquals("https://portal.eduos.id/s/dipowagir/login?mobileHandoff=1&linkParent=AB12CD", result)
    }

    @Test
    fun normalizeSchoolUrl_rejectsInsecureNonLocalHttpEvenWithPreserveQuery() {
        assertNull(SchoolStorage.normalizeSchoolUrl("http://dipowagir.sch.id/login?mobileHandoff=1", preserveQuery = true))
        assertEquals(
            "http://10.0.2.2:3000/s/dipowagir/login?mobileHandoff=1",
            SchoolStorage.normalizeSchoolUrl("http://10.0.2.2:3000/s/dipowagir/login?mobileHandoff=1", preserveQuery = true)
        )
    }

    @Test
    fun extractOrigin_returnsSchemeHostAndOptionalPort() {
        assertEquals("https://dipowagir.sch.id", SchoolStorage.extractOrigin("https://dipowagir.sch.id/login?mobileHandoff=1"))
        assertEquals("http://localhost:3000", SchoolStorage.extractOrigin("http://localhost:3000/s/dipowagir/login"))
    }
}
