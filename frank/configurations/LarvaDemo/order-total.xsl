<?xml version="1.0" encoding="UTF-8"?>
<xsl:stylesheet version="2.0" xmlns:xsl="http://www.w3.org/1999/XSL/Transform" xmlns:xs="http://www.w3.org/2001/XMLSchema" exclude-result-prefixes="xs">
  <xsl:output method="xml" indent="yes" omit-xml-declaration="yes"/>
  <xsl:template match="/order">
    <orderTotal id="{@id}" currency="EUR">
      <lines><xsl:value-of select="count(line)"/></lines>
      <total><xsl:value-of select="format-number(sum(for $l in line return xs:decimal($l/@qty) * xs:decimal($l/@price)), '0.00')"/></total>
      <processedAt><xsl:value-of select="current-dateTime()"/></processedAt>
    </orderTotal>
  </xsl:template>
</xsl:stylesheet>
