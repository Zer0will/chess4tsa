$images = @{
    "logo.png" = "https://www.247chess.com/images/logo.png";
    "home.png" = "https://www.247chess.com/images/icons/home.png";
    "undo.png" = "https://www.247chess.com/images/icons/undo.png";
    "hint.png" = "https://www.247chess.com/images/icons/hint.png";
}

$wc = New-Object System.Net.WebClient
$wc.Headers.Add("User-Agent", "Mozilla/5.0")

foreach ($image in $images.GetEnumerator()) {
    $url = $image.Value
    $filename = $image.Name
    $filepath = "images/$filename"
    try {
        $wc.DownloadFile($url, $filepath)
    } catch {

    }
}