/** P0-RECEIPT-DIAG-01: editor-only read-only diagnostic. No uploads or property writes. */
function diagnosePhase0ReceiptAccess() {
  var result = {diagnostic: 'P0-RECEIPT-DIAG-01', checks: {}}, stage = 'configuration';
  try {
    var id = PropertiesService.getScriptProperties().getProperty('TEST_RECEIPT_FOLDER_ID');
    result.checks.expected_folder = id === '1-vv_tcc2pZdZSil080KeVA90-u-qFXVi';
    if (!result.checks.expected_folder) { result.code = 'FOLDER_ID_MISMATCH'; }
    else {
      stage = 'folder-open'; var folder = DriveApp.getFolderById(id);
      stage = 'folder-trash'; result.checks.not_trashed = !folder.isTrashed();
      stage = 'folder-sharing'; result.checks.private = folder.getSharingAccess() === DriveApp.Access.PRIVATE;
      stage = 'failed-file-lookup'; result.checks.failed_upload_file_present = folder.getFilesByName('5a4fce04-9d87-4bd4-b668-4d9c658001d0').hasNext();
      result.code = 'READ_CHECKS_COMPLETED';
    }
  } catch (_) { result.code = 'SERVICE_EXCEPTION_REDACTED'; }
  result.stage = stage;
  console.log(JSON.stringify(result));
  return result;
}
