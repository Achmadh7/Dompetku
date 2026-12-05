package id.dompetku.dompetku;

import static org.junit.Assert.assertEquals;
import org.junit.Test;

public class AppMetadataTest {
    @Test
    public void applicationId_matchesDompetkuPackage() {
        assertEquals("id.dompetku.dompetku", AppMetadataTest.class.getPackage().getName());
    }
}
